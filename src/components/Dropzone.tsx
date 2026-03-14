import React, { useCallback } from 'react';
import { Upload, FileType } from 'lucide-react';

interface DropzoneProps {
  onFilesAccepted: (files: File[]) => void;
}

export function Dropzone({ onFilesAccepted }: DropzoneProps) {
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    
    const files = Array.from(e.dataTransfer.files) as File[];
    const pptxFiles = files.filter(file => file.name.endsWith('.pptx'));
    
    if (pptxFiles.length > 0) {
      onFilesAccepted(pptxFiles);
    } else if (files.length > 0) {
      alert('Please upload .pptx files');
    }
  }, [onFilesAccepted]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const pptxFiles = (Array.from(files) as File[]).filter(file => file.name.endsWith('.pptx'));
      onFilesAccepted(pptxFiles);
    }
  }, [onFilesAccepted]);

  return (
    <div 
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      className="border-2 border-dashed border-slate-300 rounded-2xl p-16 text-center hover:bg-emerald-50/50 hover:border-emerald-400 transition-all cursor-pointer group bg-white shadow-sm"
    >
      <input 
        type="file" 
        accept=".pptx" 
        multiple
        className="hidden" 
        id="file-upload"
        onChange={handleFileInput}
      />
      <label htmlFor="file-upload" className="cursor-pointer flex flex-col items-center gap-5">
        <div className="w-20 h-20 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center group-hover:scale-110 group-hover:bg-emerald-100 transition-all shadow-sm border border-emerald-100">
          <Upload size={36} />
        </div>
        <div>
          <h3 className="text-xl font-bold text-slate-900 group-hover:text-emerald-800 transition-colors">Select PowerPoint Files</h3>
          <p className="text-slate-500 mt-2 text-base">Drag and drop or click to browse</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400 uppercase tracking-wider font-medium">
          <FileType size={14} />
          <span>.PPTX files only</span>
        </div>
      </label>
    </div>
  );
}
