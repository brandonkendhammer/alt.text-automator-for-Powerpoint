import React, { useState, useEffect } from 'react';
import { Key, ExternalLink, ShieldCheck, X, LogOut, Check, AlertCircle } from 'lucide-react';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (key: string) => void;
  savedKey: string;
}

export function ApiKeyModal({ isOpen, onClose, onSave, savedKey }: ApiKeyModalProps) {
  const [key, setKey] = useState(savedKey);
  const [error, setError] = useState('');

  useEffect(() => {
    setKey(savedKey);
    setError('');
  }, [savedKey, isOpen]);

  if (!isOpen) return null;

  const handleRemoveKey = () => {
    setKey('');
    onSave('');
    onClose();
  };

  const handleSave = () => {
    // Basic validation: Gemini API keys usually start with AIza
    if (key.trim() && !key.trim().startsWith('AIza')) {
      setError("That doesn't look like a valid Google API key. It should start with 'AIza'.");
      return;
    }
    
    setError('');
    onSave(key.trim());
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-white sticky top-0 z-10">
          <div className="flex items-center gap-3 text-slate-900">
            <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center text-indigo-600 shadow-sm border border-indigo-100">
              <Key size={20} />
            </div>
            <div>
              <h2 className="font-bold text-xl">Unlock AI Features</h2>
              <p className="text-xs text-slate-500 mt-0.5">Connect your free Google AI account</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-700 transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-8">
          
          {!savedKey && (
            <div className="space-y-6">
              <div className="bg-indigo-50/50 border border-indigo-100 p-5 rounded-xl text-sm text-indigo-900 leading-relaxed">
                To keep this tool free and process your slides securely, it uses your personal (and free!) Google AI account rather than a shared server. It takes 30 seconds to set up.
              </div>

              {/* Step 1 */}
              <div className="relative">
                <div className="absolute top-8 bottom-0 left-[19px] w-0.5 bg-slate-100" />
                <div className="flex gap-4 relative">
                  <div className="flex-shrink-0 w-10 h-10 bg-indigo-600 text-white rounded-full flex items-center justify-center font-bold shadow-md z-10 border-4 border-white">
                    1
                  </div>
                  <div className="pt-2 pb-6">
                    <h3 className="font-bold text-slate-900 text-lg mb-2">Create your free key</h3>
                    <p className="text-sm text-slate-600 mb-4">
                      Click the button below to open Google AI Studio safely in a new tab. You may need to sign in with your normal Google account.
                    </p>
                    <a 
                      href="https://aistudio.google.com/app/apikey" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-white text-indigo-700 border-2 border-indigo-100 hover:border-indigo-600 hover:bg-indigo-50 rounded-xl text-sm font-bold transition-all shadow-sm group"
                    >
                      <img src="https://www.gstatic.com/images/branding/googlelogo/svg/googlelogo_clr_74x24px.svg" alt="Google" className="h-[18px]" />
                      <span>Get Free API Key</span>
                      <ExternalLink size={16} className="text-indigo-400 group-hover:text-indigo-600 transition-colors" />
                    </a>
                  </div>
                </div>
              </div>

              {/* Step 2 */}
              <div className="relative">
                <div className="absolute top-8 bottom-0 left-[19px] w-0.5 bg-slate-100" />
                <div className="flex gap-4 relative">
                  <div className="flex-shrink-0 w-10 h-10 bg-indigo-600 text-white rounded-full flex items-center justify-center font-bold shadow-md z-10 border-4 border-white">
                    2
                  </div>
                  <div className="pt-2 pb-6 w-full">
                    <h3 className="font-bold text-slate-900 text-lg mb-2">Copy the blue button</h3>
                    <p className="text-sm text-slate-600">
                      Once there, click the large blue button that says <strong>"Create API key"</strong>, and copy the long string of text it gives you.
                    </p>
                  </div>
                </div>
              </div>

              {/* Step 3 */}
              <div className="flex gap-4 relative">
                <div className="flex-shrink-0 w-10 h-10 bg-indigo-600 text-white rounded-full flex items-center justify-center font-bold shadow-md z-10 border-4 border-white">
                  3
                </div>
                <div className="pt-2 w-full">
                  <h3 className="font-bold text-slate-900 text-lg mb-3">Paste it here</h3>
                  
                  <div className="space-y-3">
                    <div className="relative group">
                      <input
                        type="password"
                        value={key}
                        onChange={(e) => {
                          setKey(e.target.value);
                          if (error) setError(''); // Clear error on typing
                        }}
                        placeholder="Paste your key here (starts with AIza...)"
                        className={`w-full p-4 pl-12 rounded-xl border-2 text-sm transition-all outline-none font-mono ${
                          error 
                            ? 'border-red-300 focus:border-red-500 focus:ring-4 focus:ring-red-500/10 bg-red-50/30' 
                            : 'border-slate-200 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 group-hover:border-slate-300'
                        }`}
                      />
                      <Key size={18} className={`absolute left-4 top-4 ${error ? 'text-red-400' : 'text-slate-400 group-hover:text-indigo-500 transition-colors'}`} />
                    </div>

                    {error && (
                      <div className="flex items-start gap-2 text-sm text-red-600 bg-red-50 p-3 rounded-lg border border-red-100">
                        <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
                        <p>{error}</p>
                      </div>
                    )}
                    
                    <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-100">
                      <ShieldCheck size={16} className="text-emerald-500 flex-shrink-0" />
                      <p>Your key is stored securely in your browser and is <strong>never</strong> sent to our servers. Only Google sees it.</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Manage Saved Key Mode */}
          {savedKey && (
            <div className="space-y-6">
              <div className="flex flex-col items-center justify-center py-6 text-center space-y-4">
                <div className="w-16 h-16 bg-emerald-50 text-emerald-500 rounded-full flex items-center justify-center ring-4 ring-emerald-50">
                  <Check size={32} />
                </div>
                <div>
                  <h3 className="font-bold text-xl text-slate-900">API Key Active</h3>
                  <p className="text-slate-500 mt-1">You are ready to generate alt text.</p>
                </div>
              </div>

              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Update Key</label>
                <div className="relative">
                  <input
                    type="password"
                    value={key}
                    onChange={(e) => {
                      setKey(e.target.value);
                      if (error) setError('');
                    }}
                    className={`w-full p-3 pl-10 rounded-lg border bg-white text-sm transition-all outline-none font-mono ${
                      error ? 'border-red-300 focus:border-red-500' : 'border-slate-300 focus:border-indigo-500'
                    }`}
                  />
                  <Key size={16} className="absolute left-3 top-3.5 text-slate-400" />
                </div>
                {error && (
                  <p className="text-xs text-red-600 flex items-center gap-1"><AlertCircle size={12}/> {error}</p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-between items-center px-6">
          {savedKey ? (
            <button 
              onClick={handleRemoveKey}
              className="px-4 py-2.5 text-red-600 hover:bg-red-50 rounded-lg text-sm font-bold transition-colors flex items-center gap-2"
            >
              <LogOut size={16} />
              Remove Key
            </button>
          ) : (
            <div></div> // Spacer
          )}
          
          <div className="flex gap-3 w-full sm:w-auto mt-4 sm:mt-0">
            <button 
              onClick={onClose}
              className="flex-1 sm:flex-none px-6 py-2.5 text-slate-600 hover:bg-slate-200 rounded-xl text-sm font-bold transition-colors"
            >
              Cancel
            </button>
            <button 
              onClick={handleSave}
              disabled={!key.trim() || key === savedKey}
              className="flex-1 sm:flex-none px-8 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700 hover:shadow-lg hover:-translate-y-0.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none flex items-center justify-center gap-2"
            >
              <Check size={18} />
              {savedKey ? 'Update Key' : 'Save Key'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
