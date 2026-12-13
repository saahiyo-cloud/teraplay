import React, { useState, useEffect } from 'react';
import { useLocation, useSearchParams, useNavigate } from 'react-router-dom';
import { FileText, Image as ImageIcon, Archive, FileAudio, File, Download, Loader, CircleAlert, Maximize } from 'kubai-icons-react/duotone';
import { ArrowLeft } from 'kubai-icons-react';
import { m, AnimatePresence } from 'motion/react';
import { api } from '../lib/api';

const getFileIconAndColor = (filename) => {
  const ext = filename.split('.').pop().toLowerCase();

  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) {
    return {
      icon: <ImageIcon size={18} />,
      colorClass: 'text-amber-400 bg-amber-400/10 border-amber-400/20',
      isImage: true
    };
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return {
      icon: <Archive size={18} trigger="parent" />,
      colorClass: 'text-emerald-400 bg-emerald-400/10 border-emerald-400/20'
    };
  }
  if (['pdf'].includes(ext)) {
    return {
      icon: <FileText size={18} trigger="parent" />,
      colorClass: 'text-rose-400 bg-rose-400/10 border-rose-400/20'
    };
  }
  if (['doc', 'docx', 'txt', 'rtf', 'odt'].includes(ext)) {
    return {
      icon: <FileText size={18} trigger="parent" />,
      colorClass: 'text-blue-400 bg-blue-400/10 border-blue-400/20'
    };
  }
  if (['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(ext)) {
    return {
      icon: <FileAudio size={18} trigger="parent" />,
      colorClass: 'text-purple-400 bg-purple-400/10 border-purple-400/20'
    };
  }

  return {
    icon: <File size={18} trigger="parent" />,
    colorClass: 'text-muted bg-surface-elevated border-custom-border'
  };
};

export default function FilesView({ onPreviewImage }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const url = searchParams.get('url') || '';

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);

  useEffect(() => {
    if (location.state?.resolvedData) {
      setData(location.state.resolvedData);
    } else if (url) {
      const fetchDetails = async () => {
        setLoading(true);
        setError(null);
        try {
          const json = await api.resolveMedia(url, 'download');
          if (json.status === 'error') {
            throw new Error(json.message || 'Failed to resolve assets.');
          }
          setData(json);
        } catch (err) {
          console.error('FilesView fetch error:', err);
          setError(err.message || 'Failed to load document metadata.');
        } finally {
          setLoading(false);
        }
      };
      fetchDetails();
    } else {
      setError('No URL provided to resolve.');
    }
  }, [url, location.state]);

  const handleBack = () => {
    navigate(-1);
  };

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-20 gap-3">
        <Loader size={28} className="text-accent animate-spin" trigger="parent" />
        <p className="text-[13px] text-muted font-medium">Retrieving shared assets...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-20 text-center gap-4 px-4 select-none animate-fade-in">
        <div className="w-11 h-11 rounded-lg bg-rose-500/10 border border-rose-500/20 grid place-items-center text-rose-400">
          <CircleAlert size={20} trigger="parent" />
        </div>
        <div>
          <h2 className="text-[16px] font-semibold text-fg mb-1.5">Resolution failed</h2>
          <p className="text-[13px] text-muted max-w-sm leading-relaxed">{error}</p>
        </div>
        <button
          onClick={handleBack}
          className="flex items-center gap-2 px-4 py-2 bg-surface hover:bg-surface-elevated border border-custom-border text-fg rounded-md text-[13px] font-medium transition-colors cursor-pointer"
        >
          <ArrowLeft size={14} trigger="parent" />
          <span>Go back</span>
        </button>
      </div>
    );
  }

  if (!data) return null;

  const files = data.files || [];
  const title = data.title || 'Shared Folder/Files';

  return (
    <div className="max-w-4xl flex-1 flex flex-col relative pb-10">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4 mb-8 select-none">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <button
              onClick={handleBack}
              className="p-1.5 text-muted hover:text-fg hover:bg-surface rounded-md transition-colors cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft size={16} trigger="parent" />
            </button>
            <span className="text-[11px] font-medium text-accent bg-accent-muted border border-accent/25 px-2 py-0.5 rounded-md uppercase tracking-[0.4px]">
              Files Downloader
            </span>
          </div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-fg leading-tight truncate">{title}</h1>
          <p className="text-[13px] text-muted mt-1 leading-snug">
            Download non-video documents, images, and archives proxied from high-speed mirrors.
          </p>
        </div>
      </header>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 mb-6">
        <div className="linear-panel p-4 flex flex-col gap-1">
          <span className="text-[10px] font-medium text-ink-tertiary uppercase tracking-[0.4px]">Total Assets</span>
          <span className="text-lg font-mono font-semibold text-fg">{files.length} {files.length === 1 ? 'file' : 'files'}</span>
        </div>
        <div className="linear-panel p-4 flex flex-col gap-1 select-all">
          <span className="text-[10px] font-medium text-ink-tertiary uppercase tracking-[0.4px]">Share ID</span>
          <span className="text-lg font-mono font-semibold text-accent truncate">{data.share_id || 'N/A'}</span>
        </div>
        <div className="linear-panel p-4 flex flex-col gap-1 select-all col-span-2 sm:col-span-1">
          <span className="text-[10px] font-medium text-ink-tertiary uppercase tracking-[0.4px]">Sharer UK</span>
          <span className="text-lg font-mono font-semibold text-muted truncate">{data.uk || 'N/A'}</span>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <AnimatePresence initial={false}>
          {files.map((file, idx) => {
            const meta = getFileIconAndColor(file.filename || '');
            let sizeStr = 'Unknown Size';
            if (file.size_mb) {
              sizeStr = `${file.size_mb.toFixed(2)} MB`;
            } else if (file.size_bytes) {
              sizeStr = `${(file.size_bytes / (1024 * 1024)).toFixed(2)} MB`;
            }

            return (
              <m.div
                key={file.original_fs_id || idx}
                layout="position"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.18 }}
                className="linear-panel p-4 flex items-center gap-4 hover:bg-surface-elevated hover:border-hairline-strong transition-colors"
              >
                <div className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${meta.colorClass}`}>
                  {meta.icon}
                </div>

                <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <h3 className="font-medium text-[13px] sm:text-[14px] text-fg leading-snug line-clamp-1 select-all">
                    {file.filename}
                  </h3>
                  <div className="flex items-center gap-2 text-[11px] text-muted">
                    <span className="font-mono text-accent">{sizeStr}</span>
                    {file.path && (
                      <>
                        <span>•</span>
                        <span className="truncate max-w-[200px] md:max-w-md select-all" title={file.path}>
                          Path: {file.path}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {meta.isImage && (file.thumbnails?.url3 || file.thumbnails?.url2 || file.thumbnails?.url1 || file.dlink) && (
                    <button
                      onClick={() => onPreviewImage && onPreviewImage({
                        url: file.thumbnails?.url3 || file.thumbnails?.url2 || file.thumbnails?.url1 || file.dlink,
                        title: file.filename
                      })}
                      className="p-2 rounded-md bg-bg border border-custom-border text-muted hover:text-fg hover:border-hairline-strong transition-colors cursor-pointer"
                      title="Preview Image"
                    >
                      <Maximize size={14} trigger="parent" />
                    </button>
                  )}

                  <a
                    href={file.dlink}
                    download={file.filename}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-accent hover:bg-accent-hover text-white font-medium text-[12px] transition-colors cursor-pointer"
                    title="Download File"
                  >
                    <Download size={14} trigger="parent" />
                    <span className="hidden sm:inline">Download</span>
                  </a>
                </div>
              </m.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}
