import JSZip from 'jszip';

export interface SlideImage {
  id: string; // Internal relationship ID
  fileName: string; // The file path in the zip (e.g., ppt/media/image1.png)
  slideIndex: number; // 1-based index
  blob: Blob;
  currentAltText?: string;
  newAltText?: string;
  rId: string; // The relationship ID in the slide XML
  xmlPath: string; // Path to the slide XML
  isSupported: boolean; // Whether the image format is supported by the AI
}

export class PptxProcessor {
  private zip: JSZip;
  private file: File;

  constructor() {
    this.zip = new JSZip();
  }

  async load(file: File): Promise<void> {
    this.file = file;
    this.zip = await JSZip.loadAsync(file);
  }

  async extractImages(onImageFound?: (image: SlideImage) => void): Promise<SlideImage[]> {
    const images: SlideImage[] = [];
    
    // 1. Find all slides
    // We assume slides are in ppt/slides/slideX.xml
    // A more robust way is reading [Content_Types].xml or ppt/_rels/presentation.xml.rels, 
    // but iterating file names is usually safe for standard pptx.
    
    const slideFiles = Object.keys(this.zip.files).filter(name => 
      name.match(/^ppt\/slides\/slide\d+\.xml$/)
    );

    // Sort by slide number
    slideFiles.sort((a, b) => {
      const numA = parseInt(a.match(/slide(\d+)\.xml/)![1]);
      const numB = parseInt(b.match(/slide(\d+)\.xml/)![1]);
      return numA - numB;
    });

    for (const slidePath of slideFiles) {
      const slideIndex = parseInt(slidePath.match(/slide(\d+)\.xml/)![1]);
      const slideXmlStr = await this.zip.file(slidePath)?.async('string');
      if (!slideXmlStr) continue;

      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(slideXmlStr, 'application/xml');

      // Find all pictures (p:pic)
      // We need to handle namespaces, but querySelector usually works if we ignore them or use wildcards
      // simpler: getElementsByTagName
      const pics = xmlDoc.getElementsByTagName('p:pic');
      
      // We also need the relationships to map r:id to file path
      const relsPath = slidePath.replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
      const relsXmlStr = await this.zip.file(relsPath)?.async('string');
      const relsMap = new Map<string, string>(); // rId -> target

      if (relsXmlStr) {
        const relsDoc = parser.parseFromString(relsXmlStr, 'application/xml');
        const relationships = relsDoc.getElementsByTagName('Relationship');
        for (let i = 0; i < relationships.length; i++) {
          const id = relationships[i].getAttribute('Id');
          const target = relationships[i].getAttribute('Target');
          if (id && target) {
            relsMap.set(id, target);
          }
        }
      }

      for (let i = 0; i < pics.length; i++) {
        const pic = pics[i];
        
        // Get Alt Text (stored in p:cNvPr descr attribute)
        const nvPicPr = pic.getElementsByTagName('p:nvPicPr')[0];
        const cNvPr = nvPicPr?.getElementsByTagName('p:cNvPr')[0];
        const currentAltText = cNvPr?.getAttribute('descr') || '';
        const picName = cNvPr?.getAttribute('name') || `Image ${i + 1}`;

        // Get Image Reference (blipFill -> blip -> r:embed)
        const blipFill = pic.getElementsByTagName('p:blipFill')[0];
        const blip = blipFill?.getElementsByTagName('a:blip')[0];
        const rId = blip?.getAttribute('r:embed');

        if (rId && relsMap.has(rId)) {
          let target = relsMap.get(rId)!;
          // Target is usually relative like "../media/image1.png"
          // We need to resolve it to "ppt/media/image1.png"
          // Base is "ppt/slides/"
          
          let fullPath = '';
          if (target.startsWith('../')) {
             fullPath = 'ppt/' + target.replace('../', '');
          } else {
             // Sometimes it might be absolute or different, but standard is relative
             fullPath = 'ppt/slides/' + target;
          }

          // Check if file exists in zip
          if (this.zip.file(fullPath)) {
            // Determine mime type based on extension
            const ext = fullPath.split('.').pop()?.toLowerCase();
            const SUPPORTED_FORMATS = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
            let mimeType = 'image/jpeg'; // default
            if (ext === 'png') mimeType = 'image/png';
            else if (ext === 'gif') mimeType = 'image/gif';
            else if (ext === 'bmp') mimeType = 'image/bmp';
            else if (ext === 'webp') mimeType = 'image/webp';
            else if (ext === 'svg') mimeType = 'image/svg+xml';
            else if (ext === 'emf') mimeType = 'image/x-emf';
            else if (ext === 'wmf') mimeType = 'image/x-wmf';
            else if (ext === 'tiff' || ext === 'tif') mimeType = 'image/tiff';

            const isSupported = SUPPORTED_FORMATS.includes(ext || '');
            
            // JSZip async('blob') doesn't automatically set the type, so we might need to slice it or just use the data
            const blobData = await this.zip.file(fullPath)!.async('uint8array');
            const blob = new Blob([blobData as any], { type: mimeType });

            const image: SlideImage = {
              id: `${slideIndex}-${rId}`,
              fileName: picName,
              slideIndex,
              blob,
              currentAltText,
              rId,
              xmlPath: slidePath,
              isSupported
            };
            
            images.push(image);
            if (onImageFound) {
              onImageFound(image);
            }
          }
        }
      }
    }

    return images;
  }

  async updateAltText(updates: { slideIndex: number, rId: string, newAltText: string }[]): Promise<Blob> {
    // Group updates by slide to minimize file reads/writes
    const updatesBySlide = new Map<number, typeof updates>();
    for (const update of updates) {
      if (!updatesBySlide.has(update.slideIndex)) {
        updatesBySlide.set(update.slideIndex, []);
      }
      updatesBySlide.get(update.slideIndex)!.push(update);
    }

    for (const [slideIndex, slideUpdates] of updatesBySlide.entries()) {
      const slidePath = `ppt/slides/slide${slideIndex}.xml`;
      const slideXmlStr = await this.zip.file(slidePath)?.async('string');
      if (!slideXmlStr) continue;

      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(slideXmlStr, 'application/xml');
      
      // We need to modify the XML. 
      // DOMParser produces a document we can modify, but serializing it back 
      // while preserving namespaces and structure exactly can be tricky with XMLSerializer.
      // However, for simple attribute updates, it usually works fine.

      const pics = xmlDoc.getElementsByTagName('p:pic');
      
      for (const update of slideUpdates) {
        // Find the pic with the matching rId
        for (let i = 0; i < pics.length; i++) {
          const pic = pics[i];
          const blipFill = pic.getElementsByTagName('p:blipFill')[0];
          const blip = blipFill?.getElementsByTagName('a:blip')[0];
          const embedId = blip?.getAttribute('r:embed');

          if (embedId === update.rId) {
             const nvPicPr = pic.getElementsByTagName('p:nvPicPr')[0];
             const cNvPr = nvPicPr?.getElementsByTagName('p:cNvPr')[0];
             if (cNvPr) {
               cNvPr.setAttribute('descr', update.newAltText);
             }
             break;
          }
        }
      }

      const serializer = new XMLSerializer();
      const newXmlStr = serializer.serializeToString(xmlDoc);
      // XMLSerializer might add xmlns attributes that were inherited. 
      // PPTX is sensitive. Let's hope it works. 
      // Usually standard browser XMLSerializer is okay for this.
      
      this.zip.file(slidePath, newXmlStr);
    }

    return await this.zip.generateAsync({ type: 'blob' });
  }
}
