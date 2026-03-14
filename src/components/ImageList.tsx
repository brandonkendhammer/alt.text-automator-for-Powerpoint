import React, { useState, useEffect } from 'react';
import { SlideImage } from '../utils/pptx';
import { RefreshCw, Loader2 } from 'lucide-react';

interface ImageListProps {
  images: SlideImage[];
  onUpdateAltText: (id: string, text: string) => void;
  onRegenerate: (id: string) => void;
  regeneratingIds: Set<string>;
  isProcessing: boolean;
}

export function ImageList({ images, onUpdateAltText, onRegenerate, regeneratingIds, isProcessing }: ImageListProps) {
  return (
    <div className="grid grid-cols-1 gap-6">
      {images.map((img) => (
        <ImageCard 
          key={img.id} 
          image={img} 
          onUpdate={(text) => onUpdateAltText(img.id, text)}
          onRegenerate={() => onRegenerate(img.id)}
          isRegenerating={regeneratingIds.has(img.id)}
          disabled={isProcessing}
        />
      ))}
    </div>
  );
}

interface ImageCardProps {
  image: SlideImage;
  onUpdate: (t: string) => void;
  onRegenerate: () => void;
  isRegenerating: boolean;
  disabled: boolean;
}

const MAX_ALT_TEXT_LENGTH = 300;

const ImageCard: React.FC<ImageCardProps> = ({ image, onUpdate, onRegenerate, isRegenerating, disabled }) => {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [text, setText] = useState(image.newAltText || image.currentAltText || '');

  useEffect(() => {
    const url = URL.createObjectURL(image.blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [image.blob]);

  useEffect(() => {
    // Update local text if the parent updates (e.g. after AI generation)
    if (image.newAltText !== undefined) {
      setText(image.newAltText);
    }
  }, [image.newAltText]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
    onUpdate(e.target.value);
  };

  const charCount = text.length;
  const getCounterColor = () => {
    if (charCount > MAX_ALT_TEXT_LENGTH) return 'text-red-600';
    if (charCount > 200) return 'text-amber-600';
    return 'text-slate-400';
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 flex gap-6 shadow-sm hover:shadow-md transition-shadow">
      <div className="w-48 h-48 flex-shrink-0 bg-slate-100 rounded-lg overflow-hidden flex items-center justify-center border border-slate-100">
        {previewUrl && (
          <img src={previewUrl} alt="Preview" className="max-w-full max-h-full object-contain" />
        )}
      </div>
      
      <div className="flex-1 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="bg-slate-100 text-slate-600 px-2 py-1 rounded text-xs font-mono font-medium">
              Slide {image.slideIndex}
            </span>
            <span className="text-sm font-medium text-slate-900 truncate max-w-[200px]" title={image.fileName}>
              {image.fileName}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {image.currentAltText && !image.newAltText && (
              <span className="text-xs text-amber-600 bg-amber-50 px-2 py-1 rounded">
                Has existing alt text
              </span>
            )}
            {image.isSupported === false && (
              <span className="text-xs text-red-600 bg-red-50 px-2 py-1 rounded">
                Unsupported format
              </span>
            )}
            <button
              onClick={onRegenerate}
              disabled={disabled || isRegenerating || image.isSupported === false}
              title={image.isSupported === false ? 'This image format is not supported by the AI' : 'Regenerate alt text for this image'}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isRegenerating ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <RefreshCw size={12} />
              )}
              {isRegenerating ? 'Working...' : 'Regenerate'}
            </button>
          </div>
        </div>

        <div className="flex-1 flex flex-col gap-1">
          <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Alt Text
          </label>
          <textarea
            value={text}
            onChange={handleChange}
            disabled={disabled}
            className="w-full flex-1 p-3 rounded-lg border border-slate-200 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none resize-none bg-slate-50 focus:bg-white transition-colors"
            placeholder="Description will appear here..."
          />
          <div className={`text-xs font-mono text-right ${getCounterColor()} transition-colors`}>
            {charCount} / {MAX_ALT_TEXT_LENGTH}
            {charCount > MAX_ALT_TEXT_LENGTH && (
              <span className="ml-2 text-red-500 font-sans font-medium">⚠ Too long for screen readers</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
