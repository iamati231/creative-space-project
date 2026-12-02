import React, { useState, useEffect, useRef } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import './PageBuilder.css';

const BLOCK_DEFS = [
  { id: 'hero', label: 'Hero', icon: 'fa-rocket', desc: 'Fullscreen Einstieg mit Titel und Buttons' },
  { id: 'about', label: 'Über uns', icon: 'fa-users', desc: 'Team-Vorstellung mit Bild und Stats' },
  { id: 'services', label: 'Leistungen', icon: 'fa-cogs', desc: 'Service-Karten in Grid-Layout' },
  { id: 'portfolio', label: 'Portfolio', icon: 'fa-images', desc: 'Bild-Slider mit Projektbeschreibung' },
  { id: 'blog', label: 'Blog', icon: 'fa-blog', desc: 'Blog-Beiträge als Karten-Übersicht' },
  { id: 'contact', label: 'Kontakt', icon: 'fa-envelope', desc: 'Kontaktformular mit Infos und Socials' },
];

const DEFAULT_BLOCKS = BLOCK_DEFS.map(b => ({ id: b.id, enabled: true }));

function PageBuilder() {
  const { token } = useAuth();
  const [blocks, setBlocks] = useState(DEFAULT_BLOCKS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [saveError, setSaveError] = useState(''); // persists until dismissed or next successful save
  const lastSyncedBlockOrderRef = useRef(null); // raw content.page.blockOrder value last confirmed on the server
  const [draggedIdx, setDraggedIdx] = useState(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);
  const [featureFlags, setFeatureFlags] = useState({ blog: true, portfolio: true });
  const [customSections, setCustomSections] = useState([]);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionTemplate, setNewSectionTemplate] = useState('text');
  const [headerNavLinks, setHeaderNavLinks] = useState([]);
  const [footerNavLinks, setFooterNavLinks] = useState([]);
  const [editingSectionId, setEditingSectionId] = useState(null);
  const [draggedCardIdx, setDraggedCardIdx] = useState(null);
  const [sectionDrafts, setSectionDrafts] = useState({});

  useEffect(() => {
    loadBlockOrder();
  }, []);

  const loadBlockOrder = async () => {
    try {
      const [contentRes, featureRes] = await Promise.all([
        api.getSettingsByCategory(token, 'CONTENT'),
        api.getSettingsByCategory(token, 'FEATURE'),
      ]);

      const blogOn = (featureRes?.data?.find(s => s.key === 'feature.blog.enabled')?.value ?? 'true') === 'true';
      const portfolioOn = (featureRes?.data?.find(s => s.key === 'feature.portfolio.enabled')?.value ?? 'true') === 'true';
      setFeatureFlags({ blog: blogOn, portfolio: portfolioOn });

      const setting = contentRes?.data?.find(s => s.key === 'content.page.blockOrder');
      lastSyncedBlockOrderRef.current = setting?.value ?? null;
      const customSetting = contentRes?.data?.find(s => s.key === 'content.page.customSections');
      const headerNavSetting = contentRes?.data?.find(s => s.key === 'content.header.navLinks');
      const footerNavSetting = contentRes?.data?.find(s => s.key === 'content.footer.navLinks');
      let parsedCustom = [];
      if (customSetting?.value) {
        try {
          const parsed = JSON.parse(customSetting.value);
          if (Array.isArray(parsed)) parsedCustom = parsed;
        } catch {}
      }
      setCustomSections(parsedCustom);
      try { setHeaderNavLinks(headerNavSetting?.value ? JSON.parse(headerNavSetting.value) : []); } catch { setHeaderNavLinks([]); }
      try { setFooterNavLinks(footerNavSetting?.value ? JSON.parse(footerNavSetting.value) : []); } catch { setFooterNavLinks([]); }
      const customIds = parsedCustom.map((s) => s.id);

      if (setting?.value) {
        const parsed = JSON.parse(setting.value);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Merge: keep saved order, add any new blocks from BLOCK_DEFS
          const orderedIds = parsed.map(b => b.id);
          const merged = parsed.map(b => {
            const def = BLOCK_DEFS.find(d => d.id === b.id);
            const isCustom = customIds.includes(b.id);
            if (!def && !isCustom) return null;
            if (b.id === 'blog') return { ...b, enabled: b.enabled && blogOn };
            if (b.id === 'portfolio') return { ...b, enabled: b.enabled && portfolioOn };
            return { ...b };
          }).filter(Boolean);
          // Add new blocks from BLOCK_DEFS not in saved order
          BLOCK_DEFS.forEach(def => {
            if (!orderedIds.includes(def.id)) {
              const enabledByFeature = def.id === 'blog'
                ? blogOn
                : def.id === 'portfolio'
                  ? portfolioOn
                  : true;
              merged.push({ id: def.id, enabled: enabledByFeature });
            }
          });
          parsedCustom.forEach((section) => {
            if (!orderedIds.includes(section.id)) {
              merged.push({ id: section.id, enabled: true });
            }
          });
          setBlocks(merged);
          return;
        }
      }

      const fallback = DEFAULT_BLOCKS.map((b) => {
        if (b.id === 'blog') return { ...b, enabled: blogOn };
        if (b.id === 'portfolio') return { ...b, enabled: portfolioOn };
        return b;
      });
      setBlocks([...fallback, ...parsedCustom.map((section) => ({ id: section.id, enabled: true }))]);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const saveBlockOrder = async (newBlocks, previousBlocks = blocks) => {
    setSaving(true);
    try {
      // Smallest useful concurrent-tab mitigation: re-check the server value against what
      // this tab last saw before overwriting the whole array last-write-wins.
      const conflictCheck = await api.getSettingsByCategory(token, 'CONTENT');
      const serverValue = conflictCheck?.data?.find(s => s.key === 'content.page.blockOrder')?.value ?? null;
      if (serverValue !== lastSyncedBlockOrderRef.current) {
        const reload = window.confirm(
          'Die Seitenstruktur wurde inzwischen an anderer Stelle geändert (z. B. in einem anderen Tab). ' +
          'OK = Seite neu laden, um nichts zu überschreiben. Abbrechen = trotzdem mit dieser Version speichern.'
        );
        if (reload) {
          window.location.reload();
          return;
        }
      }

      const nextRaw = JSON.stringify(newBlocks);
      await api.updateSetting(token, 'content.page.blockOrder', nextRaw);
      await syncNavOrder(newBlocks);
      lastSyncedBlockOrderRef.current = nextRaw;
      setSaveError('');
      setMessage('Reihenfolge gespeichert!');
      setTimeout(() => setMessage(''), 2500);
    } catch (e) {
      setBlocks(previousBlocks);
      setSaveError('Fehler beim Speichern – letzte Änderung wurde zurückgesetzt.');
    } finally {
      setSaving(false);
    }
  };

  const saveCustomSections = async (sections) => {
    await api.updateSetting(token, 'content.page.customSections', JSON.stringify(sections));
  };

  const saveNavLinks = async (headerLinks, footerLinks) => {
    await Promise.all([
      api.updateSetting(token, 'content.header.navLinks', JSON.stringify(headerLinks)),
      api.updateSetting(token, 'content.footer.navLinks', JSON.stringify(footerLinks)),
    ]);
    setHeaderNavLinks(headerLinks);
    setFooterNavLinks(footerLinks);
  };

  const syncNavOrder = async (orderedBlocks) => {
    const blockHrefs = orderedBlocks.map((b) => `#${b.id}`);
    const reorder = (links) => {
      const byHref = new Map(links.map((l) => [l.href, l]));
      const ordered = blockHrefs
        .map((href) => byHref.get(href))
        .filter(Boolean);
      const leftovers = links.filter((l) => !blockHrefs.includes(l.href));
      return [...ordered, ...leftovers];
    };
    const nextHeader = reorder(headerNavLinks);
    const nextFooter = reorder(footerNavLinks);
    await saveNavLinks(nextHeader, nextFooter);
  };

  const slugify = (value) => String(value || '').toLowerCase().trim().replace(/[^a-z0-9äöüß\s-]/g, '').replace(/\s+/g, '-');

  const addCustomSection = async () => {
    if (!newSectionTitle.trim()) return;
    const id = `custom-${slugify(newSectionTitle)}-${Date.now().toString().slice(-4)}`;
    const section = newSectionTemplate === 'cards'
      ? {
          id,
          title: newSectionTitle.trim(),
          template: 'cards',
          heading: newSectionTitle.trim(),
          cards: [
            { title: 'Karte 1', text: 'Beschreibung für Karte 1.', image: '' },
            { title: 'Karte 2', text: 'Beschreibung für Karte 2.', image: '' },
            { title: 'Karte 3', text: 'Beschreibung für Karte 3.', image: '' },
          ],
        }
      : {
          id,
          title: newSectionTitle.trim(),
          template: 'text',
          heading: newSectionTitle.trim(),
          text: 'Bearbeite diese Sektion im Content-Editor.',
          button: { label: 'Mehr erfahren', href: '#contact' },
        };

    const nextCustomSections = [...customSections, section];
    const nextBlocks = [...blocks, { id, enabled: true }];
    const previousBlocks = blocks;

    try {
      setCustomSections(nextCustomSections);
      setBlocks(nextBlocks);
      await saveCustomSections(nextCustomSections);
      await saveBlockOrder(nextBlocks, previousBlocks);
      const href = `#${id}`;
      const nextHeaderLinks = [...headerNavLinks, { label: newSectionTitle.trim(), href }];
      const nextFooterLinks = [...footerNavLinks, { label: newSectionTitle.trim(), href }];
      await saveNavLinks(nextHeaderLinks, nextFooterLinks);
      setNewSectionTitle('');
      setMessage('Neue Sektion erstellt!');
      setTimeout(() => setMessage(''), 2500);
    } catch (e) {
      setMessage('Sektion konnte nicht erstellt werden');
      setTimeout(() => setMessage(''), 2500);
    }
  };

  const duplicateCustomSection = async (id) => {
    const source = customSections.find((s) => s.id === id);
    if (!source) return;
    const duplicateId = `custom-${slugify(source.title)}-${Date.now().toString().slice(-4)}`;
    const duplicate = { ...source, id: duplicateId, title: `${source.title} (Kopie)` };
    const nextCustomSections = [...customSections, duplicate];
    const nextBlocks = [...blocks, { id: duplicateId, enabled: true }];
    const href = `#${duplicateId}`;
    const nextHeaderLinks = [...headerNavLinks, { label: duplicate.title, href }];
    const nextFooterLinks = [...footerNavLinks, { label: duplicate.title, href }];
    const previousBlocks = blocks;

    setCustomSections(nextCustomSections);
    setBlocks(nextBlocks);
    await saveCustomSections(nextCustomSections);
    await saveBlockOrder(nextBlocks, previousBlocks);
    await saveNavLinks(nextHeaderLinks, nextFooterLinks);
  };

  const renameCustomSection = async (id) => {
    const source = customSections.find((s) => s.id === id);
    if (!source) return;
    const nextTitle = prompt('Neuer Titel für die Sektion', source.title);
    if (!nextTitle || !nextTitle.trim()) return;

    const nextCustomSections = customSections.map((s) => s.id === id ? { ...s, title: nextTitle.trim() } : s);
    const href = `#${id}`;
    const nextHeaderLinks = headerNavLinks.map((link) => link.href === href ? { ...link, label: nextTitle.trim() } : link);
    const nextFooterLinks = footerNavLinks.map((link) => link.href === href ? { ...link, label: nextTitle.trim() } : link);

    setCustomSections(nextCustomSections);
    await saveCustomSections(nextCustomSections);
    await saveNavLinks(nextHeaderLinks, nextFooterLinks);
  };

  const deleteCustomSection = async (id) => {
    const target = customSections.find((s) => s.id === id);
    if (!target) return;
    if (!window.confirm(`Sektion "${target.title}" wirklich löschen?`)) return;

    const nextCustomSections = customSections.filter((s) => s.id !== id);
    const nextBlocks = blocks.filter((b) => b.id !== id);
    const href = `#${id}`;
    const nextHeaderLinks = headerNavLinks.filter((link) => link.href !== href);
    const nextFooterLinks = footerNavLinks.filter((link) => link.href !== href);
    const previousBlocks = blocks;

    setCustomSections(nextCustomSections);
    setBlocks(nextBlocks);
    await saveCustomSections(nextCustomSections);
    await saveBlockOrder(nextBlocks, previousBlocks);
    await saveNavLinks(nextHeaderLinks, nextFooterLinks);
    if (editingSectionId === id) setEditingSectionId(null);
  };

  const updateCustomSection = async (id, updater) => {
    setCustomSections((prev) => {
      const next = prev.map((section) => {
        if (section.id !== id) return section;
        const patch = typeof updater === 'function' ? updater(section) : updater;
        return { ...section, ...patch };
      });
      saveCustomSections(next);
      return next;
    });
  };

  const editingSection = editingSectionId
    ? (sectionDrafts[editingSectionId] || customSections.find((s) => s.id === editingSectionId))
    : null;

  const updateSectionDraft = (id, updater) => {
    setSectionDrafts((prev) => {
      const base = prev[id] || customSections.find((s) => s.id === id);
      if (!base) return prev;
      const patch = typeof updater === 'function' ? updater(base) : updater;
      return { ...prev, [id]: { ...base, ...patch } };
    });
  };

  const saveSectionDraft = async (id, showMessage = true) => {
    const draft = sectionDrafts[id];
    if (!draft) return;
    const nextCustomSections = customSections.map((section) => section.id === id ? draft : section);
    setCustomSections(nextCustomSections);
    await saveCustomSections(nextCustomSections);
    setSectionDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    if (showMessage) {
      setMessage('Sektion gespeichert');
      setTimeout(() => setMessage(''), 1500);
    }
  };

  useEffect(() => {
    if (!editingSectionId) return;
    if (!sectionDrafts[editingSectionId]) return;
    const timer = setTimeout(() => {
      saveSectionDraft(editingSectionId, false);
    }, 500);
    return () => clearTimeout(timer);
  }, [sectionDrafts, editingSectionId]);

  const toggleBlock = async (id) => {
    const current = blocks.find(b => b.id === id);
    if (!current) return;
    const nextEnabled = !current.enabled;
    const updated = blocks.map(b => b.id === id ? { ...b, enabled: nextEnabled } : b);
    const previousBlocks = blocks;
    setBlocks(updated);
    await saveBlockOrder(updated, previousBlocks);

    if (id === 'blog' || id === 'portfolio') {
      const featureKey = id === 'blog' ? 'feature.blog.enabled' : 'feature.portfolio.enabled';
      try {
        await api.updateSetting(token, featureKey, String(nextEnabled));
        setFeatureFlags(prev => ({ ...prev, [id]: nextEnabled }));
      } catch (e) {
        setMessage('Feature-Flag konnte nicht synchronisiert werden');
        setTimeout(() => setMessage(''), 2500);
      }
    }
  };

  // ── Drag & Drop ──────────────────────────────────────────────────────────────
  const handleDragStart = (e, idx) => {
    setDraggedIdx(idx);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e, idx) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverIdx(idx);
  };

  const handleDragLeave = () => {
    setDragOverIdx(null);
  };

  const handleDrop = (e, idx) => {
    e.preventDefault();
    if (draggedIdx === null || draggedIdx === idx) {
      setDraggedIdx(null);
      setDragOverIdx(null);
      return;
    }
    const updated = [...blocks];
    const [moved] = updated.splice(draggedIdx, 1);
    updated.splice(idx, 0, moved);
    const previousBlocks = blocks;
    setBlocks(updated);
    setDraggedIdx(null);
    setDragOverIdx(null);
    saveBlockOrder(updated, previousBlocks);
  };

  const handleDragEnd = () => {
    setDraggedIdx(null);
    setDragOverIdx(null);
  };

  const getBlockDef = (id) => {
    const builtIn = BLOCK_DEFS.find(d => d.id === id);
    if (builtIn) return builtIn;
    const custom = customSections.find((s) => s.id === id);
    if (custom) return { label: custom.title, icon: custom.template === 'cards' ? 'fa-th-large' : 'fa-align-left', desc: 'Kundenspezifische Sektion' };
    return { label: id, icon: 'fa-cube', desc: '' };
  };
  const isFeatureLocked = (id) => (id === 'blog' && !featureFlags.blog) || (id === 'portfolio' && !featureFlags.portfolio);

  const enabledCount = blocks.filter(b => b.enabled).length;

  if (loading) {
    return (
      <AdminLayout>
        <div className="pb-page">
          <div className="pb-loading">
            <div className="pb-spinner"></div>
            <p>Laden...</p>
          </div>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div className="pb-page">
        <div className="pb-header">
          <div>
            <h1>Page Builder</h1>
            <p className="page-subtitle">Sektionen per Drag & Drop anordnen und ein-/ausblenden.</p>
          </div>
          <div className="pb-stats">
            <span className="pb-stat">
              <i className="fas fa-eye"></i> {enabledCount} von {blocks.length} sichtbar
            </span>
          </div>
        </div>

        {saveError && (
          <div className="pb-message pb-message-error" data-testid="pb-save-error">
            <i className="fas fa-exclamation-triangle"></i> {saveError}
            <button
              type="button"
              className="pb-message-dismiss"
              onClick={() => setSaveError('')}
              aria-label="Fehlermeldung schließen"
            >
              ×
            </button>
          </div>
        )}
        {message && <div className="pb-message" data-testid="pb-message">{message}</div>}

        <div className="pb-grid">
          <div className="pb-blocks-panel">
            <div className="pb-panel-header">
              <i className="fas fa-th-list"></i>
              Seiten-Sektionen
              <span className="pb-hint">Ziehen zum Sortieren</span>
            </div>

            <div className="pb-create-section">
              <input
                type="text"
                className="setting-input"
                placeholder="Neue Sektion (z. B. Testimonials)"
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
              />
              <select
                className="setting-select"
                value={newSectionTemplate}
                onChange={(e) => setNewSectionTemplate(e.target.value)}
              >
                <option value="text">Text-Sektion</option>
                <option value="cards">Karten-Sektion</option>
              </select>
              <button className="pb-toggle-btn on" onClick={addCustomSection} disabled={saving || !newSectionTitle.trim()}>
                <i className="fas fa-plus"></i> Sektion hinzufügen
              </button>
            </div>

            {customSections.length > 0 && (
              <div className="pb-custom-manage">
                {customSections.map((section) => (
                  <div className="pb-custom-manage-item" key={section.id}>
                    <span>{section.title}</span>
                    <div>
                      <button className="pb-mini-btn" onClick={() => setEditingSectionId(section.id)}>Bearbeiten</button>
                      <button className="pb-mini-btn" onClick={() => renameCustomSection(section.id)}>Umbenennen</button>
                      <button className="pb-mini-btn" onClick={() => duplicateCustomSection(section.id)}>Duplizieren</button>
                      <button className="pb-mini-btn danger" onClick={() => deleteCustomSection(section.id)}>Löschen</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {editingSection && (
              <div className="pb-custom-editor">
                <div className="pb-custom-editor-head">
                  <strong>Baukasten: {editingSection.title}</strong>
                  <div>
                    <button className="pb-mini-btn" onClick={() => saveSectionDraft(editingSection.id, true)}>Speichern</button>
                    <button className="pb-mini-btn" onClick={() => setEditingSectionId(null)}>Schließen</button>
                  </div>
                </div>

                {editingSection.template === 'cards' ? (
                  <>
                    <input
                      className="setting-input"
                      value={editingSection.heading || ''}
                      onChange={(e) => updateSectionDraft(editingSection.id, { heading: e.target.value })}
                      placeholder="Überschrift (optional)"
                    />
                    {(editingSection.cards || []).map((card, idx) => (
                      <div
                        key={`${editingSection.id}-${idx}`}
                        className="pb-card-editor-item"
                        draggable
                        onDragStart={() => setDraggedCardIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={async () => {
                          if (draggedCardIdx === null || draggedCardIdx === idx) return;
                          const nextCards = [...(editingSection.cards || [])];
                          const [moved] = nextCards.splice(draggedCardIdx, 1);
                          nextCards.splice(idx, 0, moved);
                          setDraggedCardIdx(null);
                          updateSectionDraft(editingSection.id, { cards: nextCards });
                        }}
                        onDragEnd={() => setDraggedCardIdx(null)}
                      >
                        <input
                          className="setting-input"
                          value={card.title || ''}
                          onChange={(e) => {
                            const nextCards = [...(editingSection.cards || [])];
                            nextCards[idx] = { ...nextCards[idx], title: e.target.value };
                            updateSectionDraft(editingSection.id, { cards: nextCards });
                          }}
                          placeholder="Kartentitel"
                        />
                        <textarea
                          className="setting-textarea"
                          rows={2}
                          value={card.text || ''}
                          onChange={(e) => {
                            const nextCards = [...(editingSection.cards || [])];
                            nextCards[idx] = { ...nextCards[idx], text: e.target.value };
                            updateSectionDraft(editingSection.id, { cards: nextCards });
                          }}
                          placeholder="Kartentext"
                        />
                        <input
                          className="setting-input"
                          value={card.image || ''}
                          onChange={(e) => {
                            const nextCards = [...(editingSection.cards || [])];
                            nextCards[idx] = { ...nextCards[idx], image: e.target.value };
                            updateSectionDraft(editingSection.id, { cards: nextCards });
                          }}
                          placeholder="Bild-URL (/api/public/assets/...)"
                        />
                        <button
                          className="pb-mini-btn danger"
                          onClick={async () => {
                            const nextCards = (editingSection.cards || []).filter((_, i) => i !== idx);
                            await updateCustomSection(editingSection.id, { cards: nextCards });
                          }}
                        >
                          Karte löschen
                        </button>
                      </div>
                    ))}
                    <button
                      className="pb-toggle-btn on"
                      onClick={async () => {
                        const nextCards = [...(editingSection.cards || []), { title: `Karte ${(editingSection.cards || []).length + 1}`, text: 'Neue Kartenbeschreibung', image: '' }];
                        updateSectionDraft(editingSection.id, { cards: nextCards });
                      }}
                    >
                      <i className="fas fa-plus"></i> Karte hinzufügen
                    </button>
                  </>
                ) : (
                  <div className="pb-card-editor-item">
                    <input
                      className="setting-input"
                      value={editingSection.heading || ''}
                      onChange={(e) => updateSectionDraft(editingSection.id, { heading: e.target.value })}
                      placeholder="Überschrift (optional)"
                    />
                    <textarea
                      className="setting-textarea"
                      rows={4}
                      value={editingSection.text || ''}
                      onChange={(e) => updateSectionDraft(editingSection.id, { text: e.target.value })}
                      placeholder="Textinhalt"
                    />
                    <div className="pb-create-section">
                      <input
                        className="setting-input"
                        value={editingSection.button?.label || ''}
                        onChange={(e) => updateSectionDraft(editingSection.id, { button: { ...(editingSection.button || {}), label: e.target.value } })}
                        placeholder="Button Label"
                      />
                      <input
                        className="setting-input"
                        value={editingSection.button?.href || '#contact'}
                        onChange={(e) => updateSectionDraft(editingSection.id, { button: { ...(editingSection.button || {}), href: e.target.value } })}
                        placeholder="#contact"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="pb-block-list" data-testid="page-builder-list">
              {blocks.map((block, idx) => {
                const def = getBlockDef(block.id);
                const isDragging = draggedIdx === idx;
                const isDragOver = dragOverIdx === idx && draggedIdx !== idx;

                return (
                  <div
                    key={block.id}
                    className={`pb-block-item ${!block.enabled ? 'disabled' : ''} ${isDragging ? 'dragging' : ''} ${isDragOver ? 'drag-over' : ''}`}
                    draggable
                    onDragStart={e => handleDragStart(e, idx)}
                    onDragOver={e => handleDragOver(e, idx)}
                    onDragLeave={handleDragLeave}
                    onDrop={e => handleDrop(e, idx)}
                    onDragEnd={handleDragEnd}
                    data-testid={`pb-block-${block.id}`}
                  >
                    <div className="pb-block-drag">
                      <i className="fas fa-grip-vertical"></i>
                    </div>

                    <div className="pb-block-icon-wrap" style={{ opacity: block.enabled ? 1 : 0.4 }}>
                      <i className={`fas ${def.icon}`}></i>
                    </div>

                    <div className="pb-block-info">
                      <strong>{def.label}</strong>
                      <p>{def.desc}</p>
                    </div>

                    <div className="pb-block-order">
                      <span className="pb-order-badge">{idx + 1}</span>
                    </div>

                    <div className="pb-block-toggle">
                      <button
                        className={`pb-toggle-btn ${block.enabled ? 'on' : 'off'}`}
                        onClick={() => toggleBlock(block.id)}
                        disabled={saving || isFeatureLocked(block.id)}
                        title={isFeatureLocked(block.id) ? 'In Einstellungen > Features deaktiviert' : block.enabled ? 'Ausblenden' : 'Einblenden'}
                        data-testid={`pb-toggle-${block.id}`}
                      >
                        <i className={`fas ${block.enabled ? 'fa-eye' : 'fa-eye-slash'}`}></i>
                        {isFeatureLocked(block.id) ? 'Feature aus' : block.enabled ? 'Sichtbar' : 'Versteckt'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right side info panel */}
          <div className="pb-info-panel">
            <div className="pb-panel-header">
              <i className="fas fa-info-circle"></i>
              Vorschau-Reihenfolge
            </div>
            <div className="pb-preview-list">
              <div className="pb-preview-browser">
                <div className="pb-browser-bar">
                  <span></span><span></span><span></span>
                </div>
                <div className="pb-browser-content">
                  <div className="pb-browser-header"></div>
                  {blocks.filter(b => b.enabled).map((block, i) => {
                    const def = getBlockDef(block.id);
                    return (
                      <div key={block.id} className="pb-browser-section" style={{ animationDelay: `${i * 0.05}s` }}>
                        <i className={`fas ${def.icon}`}></i>
                        <span>{def.label}</span>
                      </div>
                    );
                  })}
                  <div className="pb-browser-footer"></div>
                </div>
              </div>
            </div>

            <div className="pb-tips">
              <h4><i className="fas fa-lightbulb"></i> Tipps</h4>
              <ul>
                <li>Drag & Drop zum Umsortieren</li>
                <li>Klick auf Auge zum Ein-/Ausblenden</li>
                <li>Änderungen sofort gespeichert</li>
                <li>Header & Footer immer sichtbar</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}

export default PageBuilder;
