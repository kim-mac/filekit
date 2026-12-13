import { ArrowLeft, ArrowRight, Check, Copy, Download, Ellipsis, Eye, EyeOff, Image, LoaderCircle, Pencil, X } from 'lucide-react';
import { ScrollArea } from '../ui/scroll-area';
import { DropdownMenu } from 'radix-ui';
import { useId, useLayoutEffect, useRef, useState, type ComponentType, type PointerEvent, type ReactNode } from 'react';
import { sanitizeBaseName } from '../../lib/core/file-name';
import { formatBytes } from '../../lib/tools/image/size-estimate';
import { Button } from '../ui/button';
import { RecoveryAction } from '../ui/recovery-action';
import { useObjectUrl } from './use-object-url';
import { InlineWorkspaceProgress, type WorkspaceJob } from './workspace-progress';

export interface FileTileProps {
  id: string;
  name: string;
  baseName: string;
  extension: string;
  thumbnail?: Blob;
  thumbnailContent?: ReactNode;
  preview?: ReactNode;
  exportProgress?: WorkspaceJob;
  exportDownload?: ReactNode;
  fallbackIcon?: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;
  selected: boolean;
  details: string | readonly string[];
  estimatedBytes?: number;
  originalBytes?: number;
  edited?: boolean;
  processing: boolean;
  error?: string;
  onRetry?: () => void;
  disabled: boolean;
  ready: boolean;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  dragSource: boolean;
  dropTarget: boolean;
  hidden: boolean;
  onToggle: () => void;
  onSelect: () => void;
  onDownload: () => void;
  onCopy?: () => void;
  copyLabel?: string;
  menuOnly?: boolean;
  accent?: 'green';
  onRemove: () => void;
  onRename: (name: string) => void;
  onMove: (direction: -1 | 1) => void;
  onDrag: (x: number, y: number) => void;
  onDragEnd: (commit: boolean) => void;
}

export function FileTile({
  id, name, baseName, extension, thumbnail, thumbnailContent, preview, fallbackIcon: Icon = Image, selected, details, processing, error, disabled, ready,
  menuOnly, accent, exportProgress, exportDownload, onRetry, estimatedBytes, originalBytes, edited,
  canMoveLeft, canMoveRight, dragSource, dropTarget, hidden, onToggle, onSelect, onDownload, onCopy, copyLabel, onRemove, onRename, onMove, onDrag, onDragEnd,
}: FileTileProps) {
  const url = useObjectUrl(thumbnail);
  const [draft, setDraft] = useState<string>();
  const [invalid, setInvalid] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const inputId = useId();
  const detailValues = typeof details === 'string' ? [details] : details;
  const estimatedSize = !processing && !error && estimatedBytes !== undefined ? `≈ ${formatBytes(estimatedBytes)}` : undefined;
  const originalSize = estimatedBytes !== undefined && originalBytes !== undefined ? `Original: ${formatBytes(originalBytes)}` : undefined;
  const focusAfterRename = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const editing = draft !== undefined;
  useLayoutEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    }
  }, [editing]);
  const pointer = useRef<{ id: number; x: number; y: number; moved: boolean }>(null);
  const suppressClick = useRef(false);
  const canDrag = !disabled && (canMoveLeft || canMoveRight);

  function closeRename() {
    focusAfterRename.current = true;
    setDraft(undefined);
    setInvalid(false);
  }

  function restoreRenameFocus(node: HTMLButtonElement | null) {
    if (node && focusAfterRename.current) {
      focusAfterRename.current = false;
      node.focus();
    }
  }

  function endDrag(event: PointerEvent, commit: boolean) {
    const start = pointer.current;
    if (event.pointerId !== start?.id) return;
    pointer.current = null;
    if (start.moved) {
      suppressClick.current = commit;
      if (commit) onDrag(event.clientX, event.clientY);
      onDragEnd(commit);
    }
  }

  return (
    <li className="file-tile" data-file-id={id} data-drag-source={dragSource || undefined} data-drop-target={dropTarget || undefined}>
      <div className="file-row" data-hidden={hidden || undefined} data-menu-open={menuOpen || undefined} data-menu-only={menuOnly || undefined} data-selected={selected || undefined}>
        {draft === undefined ? (
          <>
            <button type="button" className="select-file" aria-current={selected}
              aria-describedby={originalSize ? `${inputId}-original-size` : undefined}
              aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Control+ArrowLeft Control+ArrowRight Meta+ArrowLeft Meta+ArrowRight"
              disabled={disabled} onPointerDown={() => { suppressClick.current = false; }} onClick={event => {
                if (event.detail && suppressClick.current) {
                  suppressClick.current = false;
                  return;
                }
                onSelect();
              }} title={name} onKeyDown={event => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                if (!event.altKey && !event.ctrlKey && !event.metaKey) return;
                event.preventDefault();
                onSelect();
                onMove(event.key === 'ArrowLeft' ? -1 : 1);
              }}>
              <span className="file-thumbnail" data-draggable={canDrag || undefined}
                onPointerDown={event => {
                  if (!canDrag || !event.isPrimary || event.button !== 0) return;
                  pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={event => {
                  const start = pointer.current;
                  if (event.pointerId !== start?.id) return;
                  if (!start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 7) return;
                  start.moved = true;
                  onDrag(event.clientX, event.clientY);
                }}
                onPointerUp={event => endDrag(event, true)}
                onPointerCancel={event => endDrag(event, false)}
                onLostPointerCapture={event => endDrag(event, false)}>
                {thumbnailContent ?? (url ? (
                  /* eslint-disable-next-line @next/next/no-img-element -- Local worker thumbnail. */
                  <img src={url} alt="" draggable={false} />
                ) : <Icon size={21} aria-hidden />)}
              </span>
              <span className="file-name">{name}</span>
              <small className={error ? 'file-details file-error' : 'file-details'}>
                {processing && <LoaderCircle size={12} className="file-spinner" aria-hidden />}
                {detailValues.map((value, index) => <span className="file-detail" key={index} title={value}>
                  {index > 0 && ' · '}{value}
                </span>)}
                {estimatedSize && <span className="file-detail file-size" data-estimated-bytes={estimatedBytes}
                  title={originalSize ? `${estimatedSize} (${originalSize})` : estimatedSize}>
                  {' · '}{estimatedSize}
                </span>}
                {edited && <span className="file-edited">Edited</span>}
              </small>
              {preview}
            </button>
            {originalSize && <span id={`${inputId}-original-size`} hidden>{originalSize}</span>}
            <div className="file-actions">
              <Button type="button" size="icon-sm" variant="secondary" disabled={disabled} onClick={onToggle}
                aria-label={hidden ? 'Show file' : 'Hide file'} title={hidden ? 'Show file' : 'Hide file'}>
                {hidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              </Button>
              {!menuOnly && <>
                <Button aria-label={`Download ${name}`} title="Download with edits" type="button" size="icon-sm"
                  variant="secondary" disabled={disabled || !ready} onClick={onDownload}><Download aria-hidden /></Button>
                <Button ref={restoreRenameFocus} aria-label={`Rename ${name}`} title="Rename file" type="button" size="icon-sm"
                  variant="secondary" disabled={disabled} onClick={() => setDraft(baseName)}><Pencil aria-hidden /></Button>
              </>}
              <DropdownMenu.Root open={menuOpen} onOpenChange={open => {
                if (!open || !disabled) setMenuOpen(open);
              }} modal={false}>
                <DropdownMenu.Trigger asChild>
                  <Button ref={menuOnly ? restoreRenameFocus : undefined} aria-label={`Actions for ${name}`} title="File actions" type="button" size="icon-sm"
                    variant="secondary" aria-disabled={disabled || undefined} disabled={!menuOnly && !ready && !canMoveLeft && !canMoveRight}>
                    <Ellipsis aria-hidden />
                  </Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content className="file-menu" data-accent={accent} sideOffset={4} align={menuOnly ? 'end' : 'start'}>
                    <ScrollArea className="menu-scroll-area">
                      {menuOnly && <>
                        <DropdownMenu.Item onSelect={() => setDraft(baseName)}><Pencil size={16} aria-hidden /> Rename</DropdownMenu.Item>
                        <DropdownMenu.Item disabled={!ready} onSelect={onDownload}><Download size={16} aria-hidden /> Download</DropdownMenu.Item>
                      </>}
                      {copyLabel && <DropdownMenu.Item disabled={!onCopy} onSelect={onCopy}><Copy size={16} aria-hidden /> {copyLabel}</DropdownMenu.Item>}
                      <DropdownMenu.Item disabled={!canMoveLeft} onSelect={() => onMove(-1)}><ArrowLeft size={16} aria-hidden /> Move left</DropdownMenu.Item>
                      <DropdownMenu.Item disabled={!canMoveRight} onSelect={() => onMove(1)}><ArrowRight size={16} aria-hidden /> Move right</DropdownMenu.Item>
                      {menuOnly && <DropdownMenu.Item data-tone="danger" onSelect={onRemove}><X size={16} aria-hidden /> Remove</DropdownMenu.Item>}
                    </ScrollArea>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
              {!menuOnly && <Button aria-label={`Remove ${name}`} title="Remove file" type="button" size="icon-sm"
                variant="secondary" data-tone="danger" disabled={disabled} onClick={onRemove}><X aria-hidden /></Button>}
            </div>
          </>
        ) : (
          <form className="file-rename" onSubmit={event => {
            event.preventDefault();
            if (disabled) return;
            const valid = sanitizeBaseName(draft);
            if (!valid) {
              setInvalid(true);
              return;
            }
            onRename(valid);
            closeRename();
          }} onKeyDown={event => {
            if (event.key === 'Escape') {
              event.preventDefault();
              closeRename();
            }
          }}>
            <label htmlFor={inputId}>File name</label>
            <div className="file-rename-input">
              <input id={inputId} value={draft} disabled={disabled} aria-invalid={invalid || undefined} aria-describedby={invalid ? `${inputId}-error` : undefined}
                ref={input}
                onChange={event => { setDraft(event.target.value); setInvalid(false); }} />
              <span>{extension}</span>
            </div>
            {invalid && <p id={`${inputId}-error`} className="file-error" role="alert">Enter a file name.</p>}
            <div className="file-rename-actions">
              <Button type="submit" size="icon-sm" aria-label="Save file name" title="Save file name" disabled={disabled}><Check aria-hidden /></Button>
              <Button type="button" size="icon-sm" variant="outline" aria-label="Cancel rename" title="Cancel rename" onClick={closeRename}><X aria-hidden /></Button>
            </div>
          </form>
        )}
      </div>
      {exportProgress && <InlineWorkspaceProgress job={exportProgress} />}
      {exportDownload && <div className="file-export-result">{exportDownload}</div>}
      {error && <div className="file-recovery">
        <span role="alert">{error}</span>
        <RecoveryAction message={error} onRetry={onRetry} disabled={disabled} />
      </div>}
    </li>
  );
}
