// Display → Imagens (#/display/imagens): enviar fotos e desenhos para mostrar na tela e-ink.
// Cada imagem é guardada diminuída e em tons de cinza; o card "Imagem" desenha em preto e
// branco puro (regras em src/display/photo.js).

import { useEffect, useRef, useState } from 'preact/hooks';
import { Loader2, MonitorUp, Pencil, Trash2, Upload } from 'lucide-preact';
import { useStore } from '../storage/store.js';
import { addPhoto, addPhotoCard, deletePhoto, photoUses, putPhotoInCard, renamePhoto } from '../storage/photoActions.js';
import { cardTitle } from '../display/DisplayRender.jsx';
import { MAX_PHOTOS, MAX_PHOTO_NAME, photoList } from '../display/photo.js';
import { drawEink } from '../display/photoCanvas.js';
import { DisplayTabs } from './DisplayPage.jsx';
import { Modal, confirmDialog, toast } from '../components/ui.jsx';
import { PlaceModal } from './display/PlaceModal.jsx';

export function PhotosPage() {
  const s = useStore();
  const list = photoList(s.photos);
  const readOnly = !!s.cloud?.readOnly;
  const [busy, setBusy] = useState(0);
  const [over, setOver] = useState(false);
  const [editing, setEditing] = useState(null);
  const [placing, setPlacing] = useState(null);
  const fileRef = useRef(null);

  const send = async (files) => {
    const images = [...(files ?? [])];
    if (!images.length) return;
    setBusy((n) => n + images.length);
    let ok = 0;
    for (const f of images) {
      try {
        await addPhoto(f);
        ok++;
      } catch (err) {
        toast(err.message || 'Não foi possível enviar a imagem');
      } finally {
        setBusy((n) => n - 1);
      }
    }
    if (ok) toast(ok === 1 ? 'Imagem guardada' : `${ok} imagens guardadas`);
  };

  return (
    <div>
      <div class="page-head">
        <div class="grow">
          <h1>Display</h1>
          <p class="sub">Imagens para mostrar na tela e-ink, num card "Imagem"</p>
        </div>
      </div>
      <DisplayTabs tab="imagens" />

      {!readOnly && (
        <label
          class={`card photo-drop ${over ? 'over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            send(e.dataTransfer?.files);
          }}
        >
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            class="sr-only"
            aria-label="Escolher imagens"
            onChange={(e) => {
              send(e.currentTarget.files);
              e.currentTarget.value = '';
            }}
          />
          {busy ? <Loader2 size={28} class="spin" /> : <Upload size={28} />}
          <strong>{busy ? 'Preparando a imagem…' : 'Adicionar imagem'}</strong>
          <span class="muted small">
            Toque para escolher (ou arraste aqui) uma foto ou desenho, colorido mesmo. O PanelAI guarda em tons de cinza e, na tela, mostra em preto e branco
            com pontinhos. Até {MAX_PHOTOS} imagens.
          </span>
        </label>
      )}

      {list.length ? (
        <div class="photo-grid">
          {list.map((p) => (
            <PhotoCard key={p.id} photo={p} layouts={s.displayLayouts} readOnly={readOnly} onEdit={() => setEditing(p)} onPlace={() => setPlacing(p)} />
          ))}
        </div>
      ) : (
        <p class="muted" style="text-align:center;margin:24px 0">Nenhuma imagem ainda.</p>
      )}
      {editing && <RenameModal photo={editing} onClose={() => setEditing(null)} />}
      {placing && <PlacePhoto photo={placing} onClose={() => setPlacing(null)} />}
    </div>
  );
}

function PhotoCard({ photo, layouts, readOnly, onEdit, onPlace }) {
  const uses = photoUses(photo.id, layouts).length;
  const remove = async () => {
    const ok = await confirmDialog({
      title: `Apagar "${photo.name}"?`,
      message: uses ? `Ela está em ${uses === 1 ? '1 card' : `${uses} cards`} do display, que ficarão sem imagem.` : 'A imagem sai do PanelAI.',
      confirmLabel: 'Apagar imagem',
      danger: true,
    });
    if (!ok) return;
    const undo = deletePhoto(photo.id);
    toast('Imagem apagada', { action: { label: 'Desfazer', onClick: undo } });
  };
  return (
    <figure class="card photo-item" aria-label={photo.name}>
      <EinkPreview photo={photo} />
      <figcaption>
        <span class="photo-name" title={photo.name}>
          {photo.name}
        </span>
        <span class="muted small">{uses ? `Em ${uses === 1 ? '1 card' : `${uses} cards`}` : 'Fora do display'}</span>
      </figcaption>
      {!readOnly && (
        <div class="photo-actions">
          <button type="button" class="btn btn-secondary btn-sm" onClick={onPlace}>
            <MonitorUp size={15} /> Pôr no display
          </button>
          <button type="button" class="icon-btn" aria-label={`Mudar o nome de ${photo.name}`} onClick={onEdit}>
            <Pencil size={16} />
          </button>
          <button type="button" class="icon-btn" aria-label={`Apagar ${photo.name}`} onClick={remove}>
            <Trash2 size={16} />
          </button>
        </div>
      )}
    </figure>
  );
}

/** Como a imagem fica na tela (preto e branco com pontilhado), num tamanho de card médio. */
function EinkPreview({ photo }) {
  const box = useRef(null);
  const ref = useRef(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // Desenha no tamanho em que aparece (1 ponto da prévia = 1 pixel da tela): encolher
    // um pontilhado depois de pronto embaralha os pontinhos.
    let last = '';
    const draw = () => {
      const k = Math.min(el.clientWidth / photo.w, el.clientHeight / photo.h);
      const w = Math.max(1, Math.floor(photo.w * k));
      const h = Math.max(1, Math.floor(photo.h * k));
      if (`${w}x${h}` === last || !ref.current) return;
      last = `${w}x${h}`;
      ref.current.style.width = `${w}px`;
      ref.current.style.height = `${h}px`;
      drawEink(ref.current, photo.image, w, h, { fit: 'contain' }).catch(() => {});
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [photo.image, photo.w, photo.h]);
  return (
    <div class="photo-preview" ref={box}>
      <canvas ref={ref} role="img" aria-label={`${photo.name} em preto e branco`} />
    </div>
  );
}

/** "Pôr no display" da imagem: card novo ou no lugar de um card do layout do display. */
function PlacePhoto({ photo, onClose }) {
  const s = useStore();
  const labelFor = (c) => (c.type === 'photo' ? `Imagem${s.photos?.[c.options?.photoId] ? ` · ${s.photos[c.options.photoId].name}` : ''}` : cardTitle(c));
  return (
    <PlaceModal
      type="photo"
      itemId={photo.id}
      labelFor={labelFor}
      onAdd={() => addPhotoCard(photo.id)}
      onPut={(layoutId, cardId) => putPhotoInCard(layoutId, cardId, photo.id)}
      onClose={onClose}
    />
  );
}

function RenameModal({ photo, onClose }) {
  const [name, setName] = useState(photo.name);
  const save = (e) => {
    e?.preventDefault();
    renamePhoto(photo.id, name);
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Nome da imagem"
      footer={
        <>
          <button type="button" class="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" class="btn btn-primary" onClick={save}>
            Salvar
          </button>
        </>
      }
    >
      <form class="form-section" onSubmit={save}>
        <label class="field">
          <span class="label">Nome</span>
          <input class="input" value={name} maxLength={MAX_PHOTO_NAME} onInput={(e) => setName(e.currentTarget.value)} autoFocus />
        </label>
      </form>
    </Modal>
  );
}

