/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Dropzone } from './components/Dropzone';
import { ImageList } from './components/ImageList';
import { PptxProcessor, SlideImage } from './utils/pptx';
import { GoogleGenAI } from '@google/genai';
import { saveAs } from 'file-saver';
import { Loader2, Download, Wand2, FileText, AlertCircle, Plus, Trash2, CheckCircle2, FolderInput, FolderOutput, Settings, Key, ShieldCheck, RefreshCw, BookOpen } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ApiKeyModal } from './components/ApiKeyModal';

// Initialize Gemini API
// We will now initialize this dynamically inside the function
// const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

interface PresentationData {
  id: string;
  file: File;
  processor: PptxProcessor;
  images: SlideImage[];
  status: 'idle' | 'scanning' | 'generating' | 'saving' | 'complete' | 'error';
  error?: string;
  progress?: { current: number; total: number };
  autoProcess?: boolean;
}

export default function App() {
  const [presentations, setPresentations] = useState<PresentationData[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isFolderMode, setIsFolderMode] = useState(false);
  
  // API Key State
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('gemini_api_key') || '');
  const [isKeyModalOpen, setIsKeyModalOpen] = useState(false);

  // Subject Context State
  const [subjectContext, setSubjectContext] = useState(() => localStorage.getItem('subject_context') || '');
  const [regeneratingIds, setRegeneratingIds] = useState<Set<string>>(new Set());

  const handleSubjectChange = (value: string) => {
    setSubjectContext(value);
    localStorage.setItem('subject_context', value);
  };

  const getPromptContext = () => {
    return subjectContext.trim()
      ? ` The images are from a presentation on the subject of "${subjectContext.trim()}", so use domain-specific vocabulary and concepts relevant to this field.`
      : '';
  };

  const selectedPresentation = presentations.find(p => p.id === selectedId);

  const supportsFileSystem = 'showDirectoryPicker' in window;

  const handleSaveKey = (key: string) => {
    setApiKey(key);
    localStorage.setItem('gemini_api_key', key);
  };

  const getAIClient = () => {
    if (!apiKey) {
      setIsKeyModalOpen(true);
      throw new Error('API Key required');
    }
    return new GoogleGenAI({ apiKey });
  };

  const handleFolderSelect = async () => {
    try {
      // @ts-ignore - File System Access API
      const sourceHandle = await window.showDirectoryPicker({
        id: 'source-folder',
        mode: 'read',
        startIn: 'desktop'
      });

      // @ts-ignore
      const destHandle = await window.showDirectoryPicker({
        id: 'dest-folder',
        mode: 'readwrite',
        startIn: 'desktop'
      });

      setIsFolderMode(true);
      const newPresentations: PresentationData[] = [];

      // Iterate through source directory
      // @ts-ignore
      for await (const entry of sourceHandle.values()) {
        if (entry.kind === 'file' && entry.name.endsWith('.pptx') && !entry.name.startsWith('~$')) {
          const file = await entry.getFile();
          newPresentations.push({
            id: Math.random().toString(36).substring(7),
            file,
            processor: new PptxProcessor(),
            images: [],
            status: 'idle',
            autoProcess: true
          });
        }
      }

      if (newPresentations.length === 0) {
        alert('No PowerPoint files found in the selected folder.');
        return;
      }

      setPresentations(prev => [...prev, ...newPresentations]);
      if (!selectedId && newPresentations.length > 0) {
        setSelectedId(newPresentations[0].id);
      }

      // Start processing queue
      processQueue(newPresentations, destHandle);

    } catch (err) {
      console.error('Folder selection cancelled or failed', err);
    }
  };

  const processQueue = async (items: PresentationData[], destHandle: any) => {
    // Process sequentially or with limited concurrency to avoid API limits
    for (const item of items) {
      await processSingleItem(item, destHandle);
    }
  };

  const processSingleItem = async (item: PresentationData, destHandle: any) => {
    const id = item.id;
    
    try {
      // 1. Scan
      updatePresentation(id, { status: 'scanning' });
      await item.processor.load(item.file);
      
      let currentImages: SlideImage[] = [];
      await item.processor.extractImages((newImage) => {
        currentImages.push(newImage);
        setPresentations(prev => prev.map(p => {
          if (p.id === id) {
            return { ...p, images: [...p.images, newImage] };
          }
          return p;
        }));
      });

      // 2. Generate
      updatePresentation(id, { status: 'generating' });
      
      const ai = getAIClient(); // Check key before starting batch
      
      const imagesToProcess = currentImages.filter(img => img.isSupported !== false); // Skip unsupported formats
      const BATCH_SIZE = 10;
      
      for (let i = 0; i < imagesToProcess.length; i += BATCH_SIZE) {
        const batch = imagesToProcess.slice(i, i + BATCH_SIZE);
        
        try {
          const parts: any[] = [];
          for (const img of batch) {
            const base64Data = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onloadend = () => {
                resolve((reader.result as string).split(',')[1]);
              };
              reader.readAsDataURL(img.blob);
            });
            parts.push({ inlineData: { mimeType: img.blob.type, data: base64Data } });
          }

          const model = 'gemini-3.1-flash-lite-preview'; 
          const prompt = `Analyze the ${batch.length} images provided above. Return a JSON array of exactly ${batch.length} strings. CRITICAL: each string MUST be between 200 and 250 characters long — no exceptions. Each string is an accurate, academic alt-text description for the corresponding image in order. Use domain-specific vocabulary appropriate for graduate students. Do not start with 'Image of' or 'Picture of'.${getPromptContext()}`;
          parts.push({ text: prompt });

          const response = await ai.models.generateContent({
            model: model,
            contents: { parts },
            config: { responseMimeType: 'application/json' }
          });

          let altTexts: string[] = [];
          try {
            const rawText = (response.text || '[]').replace(/```json/g, '').replace(/```/g, '').trim();
            altTexts = JSON.parse(rawText);
          } catch (e) {
            console.error('Failed to parse JSON response:', response.text);
            altTexts = new Array(batch.length).fill('Description unavailable due to AI formatting error');
          }

          setPresentations(prev => prev.map(p => {
            if (p.id === id) {
              const updatedImages = p.images.map(curr => {
                const batchIndex = batch.findIndex(b => b.id === curr.id);
                if (batchIndex !== -1) {
                  return { ...curr, newAltText: altTexts[batchIndex] || 'Description unavailable' };
                }
                return curr;
              });
              return { ...p, images: updatedImages };
            }
            return p;
          }));
          
          // Update local reference for saving step
          batch.forEach((img, idx) => {
            const imgIndex = currentImages.findIndex(c => c.id === img.id);
            if (imgIndex !== -1) {
              currentImages[imgIndex].newAltText = altTexts[idx] || 'Description unavailable';
            }
          });

          // Add a minimal delay between batches to respect rate limits
          if (i + BATCH_SIZE < imagesToProcess.length) {
            await new Promise(r => setTimeout(r, 2000));
          }

        } catch (e: any) {
          console.error(`Failed to generate batch`, e);
          throw e;
        }
      }

      // 3. Save
      updatePresentation(id, { status: 'saving' });
      
      const updates = currentImages
        .filter(img => img.newAltText)
        .map(img => ({
          slideIndex: img.slideIndex,
          rId: img.rId,
          newAltText: img.newAltText!
        }));

      const blob = await item.processor.updateAltText(updates);
      
      // Write to destination folder
      const newFileName = item.file.name.replace('.pptx', '_accessible.pptx');
      const fileHandle = await destHandle.getFileHandle(newFileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();

      updatePresentation(id, { status: 'complete' });

    } catch (err: any) {
      console.error(err);
      updatePresentation(id, { status: 'error', error: err.message || 'Processing failed.' });
    }
  };

  const handleFilesAccepted = async (files: File[]) => {
    const newPresentations: PresentationData[] = files.map(file => ({
      id: Math.random().toString(36).substring(7),
      file,
      processor: new PptxProcessor(),
      images: [],
      status: 'idle'
    }));

    setPresentations(prev => [...prev, ...newPresentations]);
    
    // Select the first new one if nothing is selected
    if (!selectedId && newPresentations.length > 0) {
      setSelectedId(newPresentations[0].id);
    }

    // Process each file
    newPresentations.forEach(async (pres) => {
      try {
        updatePresentation(pres.id, { status: 'scanning' });
        await pres.processor.load(pres.file);
        
        await pres.processor.extractImages((newImage) => {
          setPresentations(prev => prev.map(p => {
            if (p.id === pres.id) {
              return { ...p, images: [...p.images, newImage] };
            }
            return p;
          }));
        });
        
        updatePresentation(pres.id, { status: 'idle' });
      } catch (err) {
        console.error(err);
        updatePresentation(pres.id, { 
          status: 'error', 
          error: 'Failed to process file.' 
        });
      }
    });
  };

  const updatePresentation = (id: string, updates: Partial<PresentationData>) => {
    setPresentations(prev => prev.map(p => p.id === id ? { ...p, ...updates } : p));
  };

  const generateAltText = async (id: string) => {
    const pres = presentations.find(p => p.id === id);
    if (!pres) return;

    try {
      const ai = getAIClient(); // Will throw if no key
      
      updatePresentation(id, { status: 'generating' });
      
      // Process images in batches
      const BATCH_SIZE = 10;
      const imagesToProcess = pres.images.filter(img => !img.newAltText && img.isSupported !== false);
      
      for (let i = 0; i < imagesToProcess.length; i += BATCH_SIZE) {
        const batch = imagesToProcess.slice(i, i + BATCH_SIZE);
        
        try {
          const parts: any[] = [];
          for (const img of batch) {
            const base64Data = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onloadend = () => {
                resolve((reader.result as string).split(',')[1]);
              };
              reader.readAsDataURL(img.blob);
            });
            parts.push({ inlineData: { mimeType: img.blob.type, data: base64Data } });
          }

          const model = 'gemini-3.1-flash-lite-preview'; 
          const prompt = `Analyze the ${batch.length} images provided above. Return a JSON array of exactly ${batch.length} strings. CRITICAL: each string MUST be between 200 and 250 characters long — no exceptions. Each string is an accurate, academic alt-text description for the corresponding image in order. Use domain-specific vocabulary appropriate for graduate students. Do not start with 'Image of' or 'Picture of'.${getPromptContext()}`;
          parts.push({ text: prompt });

          const response = await ai.models.generateContent({
            model: model,
            contents: { parts },
            config: { responseMimeType: 'application/json' }
          });

          let altTexts: string[] = [];
          try {
            const rawText = (response.text || '[]').replace(/```json/g, '').replace(/```/g, '').trim();
            altTexts = JSON.parse(rawText);
          } catch (e) {
            console.error('Failed to parse JSON response:', response.text);
            altTexts = new Array(batch.length).fill('Description unavailable due to AI formatting error');
          }

          setPresentations(prev => prev.map(p => {
            if (p.id === id) {
              const updatedImages = p.images.map(curr => {
                const batchIndex = batch.findIndex(b => b.id === curr.id);
                if (batchIndex !== -1) {
                  return { ...curr, newAltText: altTexts[batchIndex] || 'Description unavailable' };
                }
                return curr;
              });
              return { ...p, images: updatedImages };
            }
            return p;
          }));

          // Add a minimal delay between batches to respect rate limits
          if (i + BATCH_SIZE < imagesToProcess.length) {
            await new Promise(r => setTimeout(r, 2000));
          }

        } catch (e: any) {
          console.error(`Failed to generate batch`, e);
          throw e;
        }
      }
      updatePresentation(id, { status: 'complete' });
    } catch (err: any) {
      if (err.message === 'API Key required') {
        updatePresentation(id, { status: 'idle' }); // Reset status so they can try again
        return;
      }
      updatePresentation(id, { status: 'error', error: err.message || 'AI generation failed.' });
    }
  };

  const generateAll = async () => {
    for (const pres of presentations) {
      if (pres.status === 'idle' || pres.status === 'error') {
        await generateAltText(pres.id);
      }
    }
  };

  const regenerateSingleImage = async (presId: string, imgId: string) => {
    const pres = presentations.find(p => p.id === presId);
    const img = pres?.images.find(i => i.id === imgId);
    if (!pres || !img) return;

    try {
      const ai = getAIClient();
      setRegeneratingIds(prev => new Set(prev).add(imgId));

      const base64Data = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
        reader.readAsDataURL(img.blob);
      });

      const prompt = `Describe this image for alt-text accessibility. CRITICAL: your response MUST be between 200 and 250 characters long — no exceptions. Use accurate, academic vocabulary appropriate for graduate students. Do not start with 'Image of' or 'Picture of'.${getPromptContext()}`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite-preview',
        contents: {
          parts: [
            { inlineData: { mimeType: img.blob.type, data: base64Data } },
            { text: prompt }
          ]
        }
      });

      const altText = response.text?.trim() || '';
      setPresentations(prev => prev.map(p => {
        if (p.id === presId) {
          return {
            ...p,
            images: p.images.map(curr =>
              curr.id === imgId ? { ...curr, newAltText: altText } : curr
            )
          };
        }
        return p;
      }));
    } catch (e: any) {
      console.error(`Failed to regenerate image ${imgId}`, e);
      alert(`Regeneration failed: ${e.message}`);
    } finally {
      setRegeneratingIds(prev => {
        const next = new Set(prev);
        next.delete(imgId);
        return next;
      });
    }
  };

  const handleUpdateAltText = (presId: string, imgId: string, text: string) => {
    setPresentations(prev => prev.map(p => {
      if (p.id === presId) {
        return {
          ...p,
          images: p.images.map(img => 
            img.id === imgId ? { ...img, newAltText: text } : img
          )
        };
      }
      return p;
    }));
  };

  const handleDownload = async (id: string) => {
    const pres = presentations.find(p => p.id === id);
    if (!pres) return;

    try {
      const updates = pres.images
        .filter(img => img.newAltText)
        .map(img => ({
          slideIndex: img.slideIndex,
          rId: img.rId,
          newAltText: img.newAltText!
        }));

      const blob = await pres.processor.updateAltText(updates);
      saveAs(blob, pres.file.name.replace('.pptx', '_accessible.pptx'));
    } catch (err) {
      console.error(err);
      alert('Failed to save file');
    }
  };

  const removePresentation = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setPresentations(prev => prev.filter(p => p.id !== id));
    if (selectedId === id) {
      setSelectedId(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-emerald-700 rounded-lg flex items-center justify-center text-white shadow-sm">
              <FileText size={18} />
            </div>
            <h1 className="font-bold text-xl tracking-tight text-slate-900">Canvas Access Automator</h1>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsKeyModalOpen(true)}
              className={`flex items-center gap-2 px-3 py-1.5 text-sm rounded-md font-medium transition-colors ${
                apiKey 
                  ? 'bg-slate-100 text-slate-600 hover:bg-slate-200' 
                  : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200'
              }`}
            >
              <Key size={14} />
              {apiKey ? 'API Key Set' : 'Set API Key'}
            </button>
            {presentations.length > 0 && (
               <button 
                onClick={generateAll}
                className="flex items-center gap-2 px-3 py-1.5 text-sm bg-indigo-50 text-indigo-700 rounded-md hover:bg-indigo-100 font-medium transition-colors"
              >
                <Wand2 size={14} />
                Generate All
              </button>
            )}
          </div>
        </div>
      </header>
      
      <ApiKeyModal 
        isOpen={isKeyModalOpen} 
        onClose={() => setIsKeyModalOpen(false)}
        onSave={handleSaveKey}
        savedKey={apiKey}
      />

      <div className="flex-1 flex overflow-hidden">
        {/* Sidebar */}
        {presentations.length > 0 && (
          <aside className="w-64 bg-white border-r border-slate-200 flex flex-col overflow-y-auto">
            <div className="p-4">
              <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-4">Presentations</h2>
              <div className="space-y-2">
                {presentations.map(pres => (
                  <div 
                    key={pres.id}
                    onClick={() => setSelectedId(pres.id)}
                    className={`p-3 rounded-lg cursor-pointer border transition-all group relative ${
                      selectedId === pres.id 
                        ? 'bg-emerald-50 border-emerald-200 shadow-sm' 
                        : 'bg-white border-transparent hover:bg-slate-50 border-slate-100'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`mt-1 ${selectedId === pres.id ? 'text-emerald-700' : 'text-slate-400'}`}>
                        <FileText size={16} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium truncate ${selectedId === pres.id ? 'text-emerald-900' : 'text-slate-700'}`}>
                          {pres.file.name}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs text-slate-500">{pres.images.length} images</span>
                          {pres.status === 'scanning' && <Loader2 size={10} className="animate-spin text-emerald-600" />}
                          {pres.status === 'generating' && <Wand2 size={10} className="text-amber-500 animate-pulse" />}
                          {pres.status === 'saving' && <FolderOutput size={10} className="text-blue-500 animate-pulse" />}
                          {pres.status === 'complete' && <CheckCircle2 size={10} className="text-emerald-500" />}
                        </div>
                      </div>
                      <button 
                        onClick={(e) => removePresentation(e, pres.id)}
                        className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 p-1 hover:bg-red-50 text-slate-400 hover:text-red-500 rounded transition-all"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              
              <div className="mt-4 pt-4 border-t border-slate-100">
                <label className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer transition-colors border border-dashed border-slate-300 hover:border-emerald-300">
                  <Plus size={16} />
                  <span>Add more files</span>
                  <input 
                    type="file" 
                    accept=".pptx" 
                    multiple
                    className="hidden" 
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        handleFilesAccepted(Array.from(e.target.files));
                      }
                    }}
                  />
                </label>
              </div>
            </div>
          </aside>
        )}

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto bg-slate-50/50 p-6 relative">
          {/* Decorative background gradients */}
          <div className="absolute top-0 left-0 w-full h-96 bg-gradient-to-br from-emerald-50 via-white to-slate-50 -z-10 bg-opacity-50 pointer-events-none" />
          
          {presentations.length === 0 ? (
            <div className="max-w-3xl mx-auto space-y-10 mt-12">
              <div className="text-center space-y-5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold uppercase tracking-widest mb-2">
                  <ShieldCheck size={14} /> ADA Compliant
                </div>
                <h2 className="text-5xl font-extrabold tracking-tight text-slate-900 lg:leading-tight">
                  Make your slides Canvas-ready.
                </h2>
                <p className="text-xl text-slate-600 max-w-2xl mx-auto leading-relaxed">
                  Automatically generate accurate, descriptive alt-text for every image in your PowerPoint presentations before uploading them to Canvas.
                </p>
              </div>

              {!apiKey && (
                <div className="bg-white border-2 border-emerald-100 rounded-2xl p-8 shadow-sm flex flex-col items-center text-center relative overflow-hidden">
                  <div className="absolute inset-0 bg-gradient-to-br from-emerald-50/50 to-transparent pointer-events-none"></div>
                  <div className="w-14 h-14 bg-emerald-100 text-emerald-700 rounded-2xl flex items-center justify-center mb-5 ring-4 ring-white shadow-sm relative z-10">
                    <Key size={28} />
                  </div>
                  <h3 className="text-2xl font-bold text-slate-900 mb-3 relative z-10">Connect AI Access</h3>
                  <p className="text-slate-600 mb-6 max-w-lg text-lg relative z-10">
                    Before uploading, you'll need to link your free Google AI account. This keeps the tool free and ensures your slides stay completely private.
                  </p>
                  <button
                    onClick={() => setIsKeyModalOpen(true)}
                    className="relative z-10 flex items-center gap-2 px-8 py-3.5 bg-emerald-700 text-white rounded-xl font-bold hover:bg-emerald-800 hover:shadow-lg transition-all"
                  >
                    Setup Free Account
                  </button>
                </div>
              )}

              <Dropzone onFilesAccepted={handleFilesAccepted} />
              
              {supportsFileSystem && (
                <div className="flex items-center justify-center gap-4 pt-4">
                  <div className="h-px bg-slate-200 flex-1"></div>
                  <span className="text-sm text-slate-400 font-medium uppercase tracking-wider">Or</span>
                  <div className="h-px bg-slate-200 flex-1"></div>
                </div>
              )}

              {supportsFileSystem && (
                <button
                  onClick={handleFolderSelect}
                  className="w-full bg-white border-2 border-slate-200 hover:border-emerald-500 hover:text-emerald-700 text-slate-600 p-5 rounded-2xl transition-all shadow-sm hover:shadow-md group flex items-center justify-center gap-4"
                >
                  <div className="p-3 bg-slate-50 rounded-xl group-hover:bg-emerald-50 text-slate-400 group-hover:text-emerald-600 transition-colors">
                    <FolderInput size={28} />
                  </div>
                  <div className="text-left">
                    <div className="font-bold text-lg text-slate-900 group-hover:text-emerald-800 transition-colors">Process Entire Folder</div>
                    <div className="text-sm text-slate-500">Auto-process multiple PPTX files in a directory at once</div>
                  </div>
                </button>
              )}
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 pb-12">
                {[
                  { icon: ShieldCheck, title: 'ADA Compliant', desc: 'Ensure all visual content meets accessibility standards for education.' },
                  { icon: Wand2, title: 'AI Automation', desc: 'Uses advanced vision models to accurately describe charts and photos.' },
                  { icon: Download, title: 'Canvas Ready', desc: 'Download a clean PPTX file ready for seamless upload to Canvas.' }
                ].map((feature, i) => (
                  <div key={i} className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                    <div className="w-12 h-12 bg-emerald-50 rounded-xl flex items-center justify-center mb-5 border border-emerald-100">
                      <feature.icon className="w-6 h-6 text-emerald-600" />
                    </div>
                    <h3 className="font-bold text-slate-900 mb-2 text-lg">{feature.title}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{feature.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : selectedPresentation ? (
            <div className="max-w-4xl mx-auto space-y-6">
              {/* Subject Context */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                  <BookOpen size={14} />
                  Course / Subject Context
                </label>
                <input
                  type="text"
                  value={subjectContext}
                  onChange={(e) => handleSubjectChange(e.target.value)}
                  placeholder="e.g. Organic Chemistry, African Politics, Machine Learning..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none bg-slate-50 focus:bg-white transition-colors"
                />
                <p className="text-xs text-slate-400 mt-1">Optional — helps the AI use discipline-specific vocabulary in descriptions.</p>
              </div>

              {/* Toolbar */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between sticky top-0 z-20">
                <div className="flex items-center gap-4">
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-slate-900">{selectedPresentation.file.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500">{selectedPresentation.images.length} images found</span>
                      {selectedPresentation.status === 'scanning' && <Loader2 size={12} className="animate-spin text-emerald-600" />}
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center gap-3">
                  <button 
                    onClick={() => generateAltText(selectedPresentation.id)}
                    disabled={selectedPresentation.status === 'generating' || selectedPresentation.status === 'scanning'}
                    className="flex items-center gap-2 px-5 py-2.5 bg-emerald-50 text-emerald-800 rounded-xl hover:bg-emerald-100 font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed border border-emerald-200"
                  >
                    {selectedPresentation.status === 'generating' ? <Loader2 size={18} className="animate-spin" /> : <Wand2 size={18} />}
                    {selectedPresentation.status === 'generating' ? 'Generating...' : 'Generate AI Text'}
                  </button>
                  <button 
                    onClick={() => handleDownload(selectedPresentation.id)}
                    disabled={selectedPresentation.status === 'scanning' || selectedPresentation.status === 'generating'}
                    className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white rounded-xl hover:bg-slate-800 font-bold transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Download size={18} />
                    Save PPTX
                  </button>
                </div>
              </div>

              {selectedPresentation.error && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg flex items-center gap-2">
                  <AlertCircle size={18} />
                  {selectedPresentation.error}
                </div>
              )}

              {selectedPresentation.images.length === 0 && selectedPresentation.status === 'scanning' && (
                <div className="flex flex-col items-center justify-center py-16 bg-white rounded-xl border border-slate-200">
                  <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mb-4">
                    <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
                  </div>
                  <h3 className="font-bold text-slate-900 text-lg">Scanning slides...</h3>
                  <p className="text-slate-500 mt-1">Looking for images that need alt text</p>
                </div>
              )}

              <ImageList 
                images={selectedPresentation.images} 
                onUpdateAltText={(imgId, text) => handleUpdateAltText(selectedPresentation.id, imgId, text)}
                onRegenerate={(imgId) => regenerateSingleImage(selectedPresentation.id, imgId)}
                regeneratingIds={regeneratingIds}
                isProcessing={selectedPresentation.status === 'generating'}
              />
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-slate-400">
              <FileText size={48} className="mb-4 opacity-20" />
              <p>Select a presentation to view images</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

