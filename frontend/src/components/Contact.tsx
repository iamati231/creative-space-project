import React, { useState, useRef, useCallback } from 'react';
import api from '../services/api';
import { useSettings } from '../context/SettingsContext';
import { socialLabel } from '../utils/socialLabel';
import { safeHref } from '../utils/safeUrl';
import { Editable } from '../sections/Editable';
import { useEditing } from '../sections/EditModeContext';
import { useEditableList } from '../sections/useEditableList';
import { LinkTarget } from '../sections/LinkTarget';
import type { SectionProps } from '../sections/types';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// The German names of the fields in the editor.
const INFO_NAMES = { address: 'Adresse', phone: 'Telefon', email: 'E-Mail-Adresse' };
const FORM_NAMES = {
  namePlaceholder: 'Feld Name',
  emailPlaceholder: 'Feld E-Mail',
  subjectPlaceholder: 'Feld Betreff',
  messagePlaceholder: 'Feld Nachricht',
  uploadLabel: 'Upload-Beschriftung',
  dropzoneText: 'Ablagetext',
  dropzoneDragging: 'Ablagetext beim Ziehen',
  dropzoneHint: 'Upload-Hinweis',
  submitLabel: 'Senden-Button',
  sendingLabel: 'Button beim Senden',
  successMsg: 'Erfolgsmeldung',
};

// Shared id/aria-invalid/aria-describedby wiring so every field (including ones with no
// validation today, like subject) follows the same pattern instead of being hand-copied.
function fieldProps(id: string, error?: string) {
  return { id, 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${id}-error` : undefined };
}

const Contact: React.FC<SectionProps<'contact'>> = ({ content, variant, anchor = 'contact' }) => {
  const { getContactNumber, getUiSetting, getFeatureEnabled } = useSettings();
  const uploadsEnabled = getFeatureEnabled('feature.contact.upload.enabled', true);
  const { sectionTitle, heading, subtext, info = {}, socials = [], form = {} } = content;
  const editing = useEditing();
  const socialList = useEditableList('socials', socials);

  const maxFiles = getContactNumber('contact.max.files', 5);
  const maxFileSizeMb = getContactNumber('contact.max.file.size.mb', 10);
  const allowedTypes = String(getUiSetting('contact', 'contact.allowed.types', 'pdf,doc,docx,png,jpg,jpeg,zip'))
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  const [formData, setFormData] = useState({ name: '', email: '', subject: '', message: '' });
  const [files, setFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  // errorLang: 'de' for German errors, '' for unknown-language (server-localised 429), undefined = no error
  const [status, setStatus] = useState<{ loading: boolean; success: boolean; error: string; errorLang?: string }>({ loading: false, success: false, error: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: '' }));
  };

  const handleDragEnter = useCallback((e: React.DragEvent<HTMLDivElement>) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); }, []);
  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); }, []);
  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => { e.preventDefault(); e.stopPropagation(); }, []);
  // A disabled dropzone must still swallow file drags: left alone, the browser opens the dropped file in this tab and
  // the visitor loses everything typed into the form. "none" shows the not-allowed cursor and withdraws the drop.
  // The editor's dropzone does the same: the dragging text would replace what is being typed in the dropzone text.
  const handleBlockedDrag = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
  }, []);

  const addFiles = (newFiles: File[]) => {
    if (!uploadsEnabled) {
      setStatus({ loading: false, success: false, error: 'Datei-Upload ist aktuell deaktiviert.' });
      return;
    }

    if (files.length >= maxFiles) {
      setStatus({ loading: false, success: false, error: `Maximal ${maxFiles} Dateien erlaubt.` });
      return;
    }

    const maxSize = maxFileSizeMb * 1024 * 1024;
    const valid: File[] = [];

    for (const file of newFiles) {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (!allowedTypes.includes(ext)) {
        setStatus({ loading: false, success: false, error: `Dateityp .${ext} ist nicht erlaubt.` });
        continue;
      }
      if (file.size > maxSize) {
        setStatus({ loading: false, success: false, error: `Datei "${file.name}" überschreitet das Limit von ${maxFileSizeMb} MB.` });
        continue;
      }
      valid.push(file);
    }

    setFiles((prev) => [...prev, ...valid].slice(0, maxFiles));
  };

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (uploadsEnabled && !editing) addFiles(Array.from(e.dataTransfer.files));
  }, [uploadsEnabled, editing, files, maxFiles, maxFileSizeMb, allowedTypes]);

  const removeFile = (index: number) => setFiles((prev) => prev.filter((_, i) => i !== index));

  const validateForm = () => {
    const nextErrors: Record<string, string> = {};
    if (!formData.name.trim()) nextErrors.name = 'Bitte geben Sie einen Namen ein.';
    if (!formData.email.trim()) nextErrors.email = 'Bitte geben Sie eine E-Mail-Adresse ein.';
    else if (!EMAIL_REGEX.test(formData.email.trim())) nextErrors.email = 'Bitte geben Sie eine gültige E-Mail-Adresse ein (z. B. name@domain.de).';
    if (!formData.message.trim()) nextErrors.message = 'Bitte geben Sie eine Nachricht ein.';
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!validateForm()) {
      setStatus({ loading: false, success: false, error: 'Bitte korrigieren Sie die markierten Felder.', errorLang: 'de' });
      return;
    }

    setStatus({ loading: true, success: false, error: '' });
    try {
      const data = new FormData();
      data.append('name', formData.name.trim());
      data.append('email', formData.email.trim());
      data.append('subject', formData.subject.trim());
      data.append('message', formData.message.trim());
      files.forEach((file) => data.append('files', file));

      await api.submitContact(data);
      setStatus({ loading: false, success: true, error: '' });
      setFormData({ name: '', email: '', subject: '', message: '' });
      setErrors({});
      setFiles([]);
      setTimeout(() => setStatus({ loading: false, success: false, error: '' }), 4000);
    } catch (error: any) {
      // errorLang attached by api.js ('de' for German messages, '' for server-localised, undefined for network errors)
      setStatus({ loading: false, success: false, error: error.message, errorLang: error.errorLang ?? '' });
    }
  };

  const uploadBlocked = !uploadsEnabled || files.length >= maxFiles;
  const uploadHint = buildUploadHint(form.dropzoneHint, allowedTypes, maxFileSizeMb, maxFiles);

  const titleText = <Editable path="sectionTitle" placeholder="Abschnittstitel">{sectionTitle}</Editable>;
  const headingText = <Editable path="heading" placeholder="Überschrift">{heading}</Editable>;
  const introText = <Editable path="subtext" placeholder="Untertext">{subtext}</Editable>;
  const infoText = (key: keyof typeof INFO_NAMES) => <Editable path={`info.${key}`} placeholder={INFO_NAMES[key]}>{info[key]}</Editable>;
  const formText = (key: keyof typeof FORM_NAMES) => <Editable path={`form.${key}`} placeholder={FORM_NAMES[key]}>{form[key]}</Editable>;
  // For the form texts that are not on screen at rest: without this list they could not be edited.
  const formTextList = (keys: (keyof typeof FORM_NAMES)[]) => editing && (
    <dl className="pe-form-texts">
      {keys.map((key) => (
        <React.Fragment key={key}>
          <dt>{FORM_NAMES[key]}</dt>
          <dd>{formText(key)}</dd>
        </React.Fragment>
      ))}
    </dl>
  );

  // The editor's target fields of the social links, after the row of icons. Outside the editor each is nothing.
  const socialTargets = socials.map((s: any, i: number) => {
    const { label, kind } = socialLabel(s);
    return <LinkTarget key={i} path={`socials.${i}.href`} value={s.href} name={kind === 'generic' ? `Eintrag ${i + 1}` : label} whenEmpty="Ohne Ziel ist das Symbol kein Link." />;
  });

  if (variant === 'minimal') {
    return (
      <section id={anchor} className="contact contact--minimal">
        <div className="container">
          <h2 className="section-title" data-aos="fade-right">{titleText}</h2>
          <div className="contact-info">
            <h3>{headingText}</h3>
            <p>{introText}</p>
            <div className="contact-details">
              <div className="contact-item"><i className="fas fa-map-marker-alt contact-icon"></i><strong>{infoText('address')}</strong></div>
              <div className="contact-item"><i className="fas fa-phone contact-icon"></i><strong>{infoText('phone')}</strong></div>
              <div className="contact-item"><i className="fas fa-envelope contact-icon"></i><strong>{infoText('email')}</strong></div>
            </div>
            <div className="social-links">
              {socials.map((s: any, i: number) => {
                const { label, kind } = socialLabel(s);
                const linkLang = kind === 'generic' ? 'en' : undefined;
                return (
                  <React.Fragment key={i}>
                    <a href={safeHref(s.href)} className="social-link" aria-label={label} lang={linkLang}>
                      <i className={s.icon} aria-hidden="true"></i>
                    </a>
                    {socialList.controls(i)}
                  </React.Fragment>
                );
              })}
            </div>
            {socialTargets}
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'full-width') {
    return (
      <section id={anchor} className="contact contact--full-width">
        <div className="container">
          <h2 className="section-title" data-aos="fade-right">{titleText}</h2>
          <form onSubmit={handleSubmit} className="contact-form" noValidate>
            {status.success && <div className="alert alert-success">{formText('successMsg')}</div>}
            {status.error && <div className="alert alert-error" lang={status.errorLang}>❌ {status.error}</div>}
            <div className="form-group">
              <label htmlFor="contact-fw-name">{formText('namePlaceholder')}</label>
              <input type="text" name="name" value={formData.name} onChange={handleChange} aria-required="true" {...fieldProps('contact-fw-name', errors.name)} />
              {errors.name && <div className="field-error" id="contact-fw-name-error">{errors.name}</div>}
            </div>
            <div className="form-group">
              <label htmlFor="contact-fw-email">{formText('emailPlaceholder')}</label>
              <input type="email" name="email" value={formData.email} onChange={handleChange} aria-required="true" {...fieldProps('contact-fw-email', errors.email)} />
              {errors.email && <div className="field-error" id="contact-fw-email-error">{errors.email}</div>}
            </div>
            <div className="form-group">
              <label htmlFor="contact-fw-subject">{formText('subjectPlaceholder')}</label>
              <input type="text" name="subject" value={formData.subject} onChange={handleChange} {...fieldProps('contact-fw-subject', errors.subject)} />
            </div>
            <div className="form-group">
              <label htmlFor="contact-fw-message">{formText('messagePlaceholder')}</label>
              <textarea name="message" rows={6} value={formData.message} onChange={handleChange} aria-required="true" {...fieldProps('contact-fw-message', errors.message)} />
              {errors.message && <div className="field-error" id="contact-fw-message-error">{errors.message}</div>}
            </div>
            <button type="submit" className="btn btn-primary" disabled={status.loading}>
              {status.loading ? <><i className="fas fa-spinner fa-spin"></i> {formText('sendingLabel')}</> : <><i className="fas fa-paper-plane"></i> {formText('submitLabel')}</>}
            </button>
          </form>
          {formTextList(['successMsg', 'sendingLabel'])}
        </div>
      </section>
    );
  }

  return (
    <section id={anchor} className="contact">
      <div className="container">
        <h2 className="section-title" data-aos="fade-right">{titleText}</h2>

        <div className="contact-content">
          <div className="contact-info" data-aos="fade-right" data-aos-delay="100">
            <h3>{headingText}</h3>
            <p>{introText}</p>

            <div className="contact-details">
              <div className="contact-item"><i className="fas fa-map-marker-alt contact-icon"></i><strong>{infoText('address')}</strong></div>
              <div className="contact-item"><i className="fas fa-phone contact-icon"></i><strong>{infoText('phone')}</strong></div>
              <div className="contact-item"><i className="fas fa-envelope contact-icon"></i><strong>{infoText('email')}</strong></div>
            </div>

            <div className="social-links">
              {socials.map((s: any, i: number) => {
                const { label, kind } = socialLabel(s);
                const linkLang = kind === 'generic' ? 'en' : undefined;
                return (
                  <React.Fragment key={i}>
                    <a href={safeHref(s.href)} className="social-link" aria-label={label} lang={linkLang}>
                      <i className={s.icon} aria-hidden="true"></i>
                    </a>
                    {socialList.controls(i)}
                  </React.Fragment>
                );
              })}
            </div>
            {socialTargets}
          </div>

          <div data-aos="fade-left" data-aos-delay="200">
            <form onSubmit={handleSubmit} className="contact-form" noValidate>
              {status.success && <div className="alert alert-success">{formText('successMsg')}</div>}
              {status.error && <div className="alert alert-error" lang={status.errorLang}>❌ {status.error}</div>}

              <div className="form-group">
                <label htmlFor="contact-name">{formText('namePlaceholder')}</label>
                <input type="text" name="name" value={formData.name} onChange={handleChange} aria-required="true" {...fieldProps('contact-name', errors.name)} />
                {errors.name && <div className="field-error" id="contact-name-error">{errors.name}</div>}
              </div>

              <div className="form-group">
                <label htmlFor="contact-email">{formText('emailPlaceholder')}</label>
                <input type="email" name="email" value={formData.email} onChange={handleChange} aria-required="true" {...fieldProps('contact-email', errors.email)} />
                {errors.email && <div className="field-error" id="contact-email-error">{errors.email}</div>}
              </div>

              <div className="form-group">
                <label htmlFor="contact-subject">{formText('subjectPlaceholder')}</label>
                <input type="text" name="subject" value={formData.subject} onChange={handleChange} {...fieldProps('contact-subject', errors.subject)} />
                {errors.subject && <div className="field-error" id="contact-subject-error">{errors.subject}</div>}
              </div>

              <div className="form-group">
                <label htmlFor="contact-message">{formText('messagePlaceholder')}</label>
                <textarea name="message" rows={4} value={formData.message} onChange={handleChange} aria-required="true" {...fieldProps('contact-message', errors.message)} />
                {errors.message && <div className="field-error" id="contact-message-error">{errors.message}</div>}
              </div>

              {uploadsEnabled && (
                <div className="form-group">
                  <label htmlFor="contact-upload" id="contact-upload-label">{formText('uploadLabel')}</label>
                  <div
                    className={`dropzone ${uploadBlocked ? 'disabled' : ''} ${isDragging ? 'dragging' : ''} ${files.length > 0 ? 'has-files' : ''}`}
                    // No button while editing: its texts would be fields inside one.
                    role={editing ? undefined : 'button'}
                    tabIndex={editing ? undefined : uploadBlocked ? -1 : 0}
                    aria-labelledby="contact-upload-label"
                    aria-describedby="contact-upload-text contact-upload-hint"
                    aria-disabled={uploadBlocked}
                    onDragEnter={uploadBlocked || editing ? handleBlockedDrag : handleDragEnter}
                    onDragLeave={uploadBlocked || editing ? handleBlockedDrag : handleDragLeave}
                    onDragOver={uploadBlocked || editing ? handleBlockedDrag : handleDragOver}
                    onDrop={handleDrop /* when blocked, addFiles rejects it with the reason */}
                    onClick={() => !uploadBlocked && fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (!uploadBlocked && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                  >
                    {/* The actual control is this div (role="button", keyboard-operable above) -
                        the native input is display:none so it's unfocusable and never reached
                        by Tab or a screen reader; its id/aria-labelledby just keep the element
                        itself correctly labeled for the rare case something queries it directly. */}
                    <input
                      id="contact-upload"
                      ref={fileInputRef}
                      type="file"
                      multiple
                      aria-labelledby="contact-upload-label"
                      accept={allowedTypes.map((ext) => `.${ext}`).join(',')}
                      onChange={(e) => addFiles(Array.from(e.target.files || []))}
                      style={{ display: 'none' }}
                      // Also while editing, where a picked file would go nowhere: a disabled input opens no picker, neither
                      // from the dropzone nor from its label.
                      disabled={uploadBlocked || editing}
                      tabIndex={-1}
                    />
                    <div className="dropzone-content">
                      <i className={`fas ${isDragging ? 'fa-cloud-download-alt' : 'fa-cloud-upload-alt'} dropzone-icon`}></i>
                      <p className="dropzone-text" id="contact-upload-text">{uploadBlocked ? `Maximal ${maxFiles} Dateien erreicht` : formText(isDragging ? 'dropzoneDragging' : 'dropzoneText')}</p>
                      <span className="dropzone-hint" id="contact-upload-hint" lang={uploadHint.lang}>{uploadHint.text}</span>
                    </div>
                  </div>

                  {files.length > 0 && (
                    <div className="file-list">
                      {files.map((file, index) => (
                        <div key={index} className="file-item">
                          <i className={`${getFileIcon(file.name)} file-icon`}></i>
                          <div className="file-info">
                            <span className="file-name">{file.name}</span>
                            <span className="file-size">{formatSize(file.size)}</span>
                          </div>
                          <button type="button" className="file-remove" aria-label={`${file.name} entfernen`} onClick={(ev) => { ev.stopPropagation(); removeFile(index); }}>
                            <i className="fas fa-times"></i>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button type="submit" className="btn btn-primary btn-full" disabled={status.loading}>
                {status.loading ? <><i className="fas fa-spinner fa-spin"></i> {formText('sendingLabel')}</> : <><i className="fas fa-paper-plane"></i> {formText('submitLabel')}</>}
              </button>
            </form>
            {formTextList(uploadsEnabled ? ['successMsg', 'sendingLabel', 'dropzoneDragging', 'dropzoneHint'] : ['successMsg', 'sendingLabel'])}
          </div>
        </div>
      </div>
    </section>
  );
};

const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const getFileIcon = (filename: string) => {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  const icons: Record<string, string> = {
    pdf: 'fas fa-file-pdf',
    doc: 'fas fa-file-word',
    docx: 'fas fa-file-word',
    png: 'fas fa-file-image',
    jpg: 'fas fa-file-image',
    jpeg: 'fas fa-file-image',
    zip: 'fas fa-file-archive',
  };
  // Own entries only: the allowed types are the administrator's to set, and icons['constructor'] is a function.
  return Object.prototype.hasOwnProperty.call(icons, ext) ? icons[ext] : 'fas fa-file';
};

function buildUploadHint(template: string, allowedTypes: string[], maxFileSizeMb: number, maxFiles: number): { text: string; lang: string } {
  const fallback = `Allowed: ${allowedTypes.join(', ')} • max. ${maxFileSizeMb}MB • up to ${maxFiles} files`;
  if (!template || typeof template !== 'string') return { text: fallback, lang: 'en' };

  const text = template
    .replace(/{{\s*types\s*}}/gi, allowedTypes.join(', '))
    .replace(/{{\s*maxSizeMb\s*}}/gi, String(maxFileSizeMb))
    .replace(/{{\s*maxFiles\s*}}/gi, String(maxFiles));
  // Template from content = German fallback by default; provenance is handled at the caller level if needed.
  return { text, lang: 'de' };
}

export default Contact;
