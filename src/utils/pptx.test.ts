import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PptxProcessor } from './pptx';
import JSZip from 'jszip';
import { JSDOM } from 'jsdom';

// We'll stub JSZip.loadAsync directly rather than using vi.mock
// to avoid ES Module conflicts.

const dom = new JSDOM();
global.DOMParser = dom.window.DOMParser;
global.XMLSerializer = dom.window.XMLSerializer;

describe('PptxProcessor', () => {
  let processor: PptxProcessor;
  let mockZip: any;

  beforeEach(() => {
    // Reset all mocks
    vi.clearAllMocks();

    processor = new PptxProcessor();

    // Create a robust mock zip object that simulates typical JSZip behavior
    mockZip = {
      files: {},
      file: vi.fn().mockImplementation((path: string, content?: any) => {
        // If content is provided, it's a write operation
        if (content !== undefined) {
          mockZip.files[path] = { name: path, dir: false, async: vi.fn().mockResolvedValue(content) };
          return mockZip;
        }

        // Read operation
        const file = mockZip.files[path];
        if (!file) return null;

        return {
          async: (type: string) => {
             if (type === 'string' && typeof file.content === 'string') {
               return Promise.resolve(file.content);
             }
             if (type === 'uint8array' && file.content instanceof Uint8Array) {
               return Promise.resolve(file.content);
             }
             // For testing purposes, if it asks for uint8array and we gave it a string, just mock it
             if (type === 'uint8array') {
               return Promise.resolve(new Uint8Array([1, 2, 3]));
             }
             return Promise.resolve(file.content);
          }
        };
      }),
      generateAsync: vi.fn().mockResolvedValue(new Blob(['mock-zip-data'])),
    };

    // Stub JSZip.loadAsync directly
    vi.spyOn(JSZip, 'loadAsync').mockResolvedValue(mockZip);
  });

  describe('extractImages', () => {
    it('should find and extract images from presentation XML', async () => {
      // 1. Setup mock file
      const mockFile = new File(['mock data'], 'presentation.pptx', { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
      
      // 2. Setup mock XML files inside the zip
      
      // Slide XML
      const slideXml = `
        <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
          <p:cSld>
            <p:spTree>
              <p:pic>
                <p:nvPicPr>
                  <p:cNvPr id="4" name="Picture 1" descr="Existing alt text" />
                </p:nvPicPr>
                <p:blipFill>
                  <a:blip r:embed="rId2" />
                </p:blipFill>
              </p:pic>
            </p:spTree>
          </p:cSld>
        </p:sld>
      `;

      // Rels XML
      const relsXml = `
        <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
          <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>
        </Relationships>
      `;

      // Add to mock files dictionary
      mockZip.files['ppt/slides/slide1.xml'] = { content: slideXml };
      mockZip.files['ppt/slides/_rels/slide1.xml.rels'] = { content: relsXml };
      mockZip.files['ppt/media/image1.png'] = { content: new Uint8Array([255, 216, 255]) }; // fake image data

      await processor.load(mockFile);

      // 3. Act
      const images = await processor.extractImages();

      // 4. Assert
      expect(images).toHaveLength(1);
      expect(images[0]).toMatchObject({
        id: '1-rId2', // slideIndex-rId
        fileName: 'Picture 1',
        slideIndex: 1,
        currentAltText: 'Existing alt text',
        rId: 'rId2',
        xmlPath: 'ppt/slides/slide1.xml'
      });
      expect(images[0].blob).toBeInstanceOf(Blob);
      expect(images[0].blob.type).toBe('image/png');
    });

    it('should handle slides with no images', async () => {
      const mockFile = new File([''], 'test.pptx');
      const slideXml = `<p:sld><p:cSld><p:spTree></p:spTree></p:cSld></p:sld>`; // No <p:pic>
      
      mockZip.files['ppt/slides/slide1.xml'] = { content: slideXml };

      await processor.load(mockFile);
      const images = await processor.extractImages();

      expect(images).toHaveLength(0);
    });
  });

  describe('updateAltText', () => {
    it('should update the descr attribute of the correct image in the XML', async () => {
      // 1. Setup
      const slideXml = `
        <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
          <p:cSld>
            <p:spTree>
              <p:pic>
                <p:nvPicPr>
                  <p:cNvPr id="4" name="Picture 1" descr="Old text" />
                </p:nvPicPr>
                <p:blipFill>
                  <a:blip r:embed="rId2" />
                </p:blipFill>
              </p:pic>
            </p:spTree>
          </p:cSld>
        </p:sld>
      `;
      mockZip.files['ppt/slides/slide1.xml'] = { content: slideXml };

      const updates = [
        { slideIndex: 1, rId: 'rId2', newAltText: 'Newly generated shiny alt text' }
      ];

      const mockFile = new File(['mock data'], 'presentation.pptx');
      await processor.load(mockFile);

      // 2. Act
      const resultBlob = await processor.updateAltText(updates);

      // 3. Assert
      // Check that zip.file was called to overwrite the XML
      // PptxProcessor calls: this.zip.file('ppt/slides/slide1.xml', newXmlStr);
      expect(mockZip.file).toHaveBeenCalledWith('ppt/slides/slide1.xml', expect.any(String));

      // Get the XML string that was passed to zip.file for the write operation
      const writeCall = mockZip.file.mock.calls.find((call: any[]) => call[0] === 'ppt/slides/slide1.xml' && call[1] !== undefined);
      expect(writeCall).toBeDefined();
      
      const updatedXml = writeCall[1];
      
      // Check if it updated the descr attribute correctly
      expect(updatedXml).toContain('descr="Newly generated shiny alt text"');
      expect(updatedXml).not.toContain('descr="Old text"');
      
      // Check it generated a blob
      expect(mockZip.generateAsync).toHaveBeenCalledWith({ type: 'blob' });
      expect(resultBlob).toBeInstanceOf(Blob);
    });
  });
});
