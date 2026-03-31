import React, { useState, useRef, useCallback } from 'react';
import api from '../services/api';
import { useContent } from '../context/ContentContext';
import { useSettings } from '../context/SettingsContext';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const Contact = ({ uploadsEnabled = true }) => {
  const content = useContent();
  const { getContactNumber, getUiSetting } = useSettings();
  const { sectionTitle, heading, subtext, info, socials, form } = content.contact;

  const maxFiles = getContactNumber('contact.max.files', 5);
  const maxFileSizeMb = getContactNumber('contact.max.file.size.mb', 10);
  const allowedTypes = String(getUiSetting('contact', 'contact.allowed.types', 'pdf,doc,docx,png,jpg,jpeg,zip'))
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  const [formData, setFormData] = useState({
    name: '', email: '', subject: '', message: '',
  });
  const [files, setFiles] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [status, setStatus] = useState({ loading: false, success: false, error: '' });
  const [errors, setErrors] = useState({});
  const fileInputRef = useRef(null);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: '' }));
  };

  const handleDragEnter = useCallback((e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); }, []);
  const handleDragLeave = useCallback((e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); }, []);
  const handleDragOver = useCallback((e) => { e.preventDefault(); e.stopPropagation(); }, []);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (uploadsEnabled) {
      addFiles(Array.from(e.dataTransfer.files));
    }
  }, [uploadsEnabled, files, maxFiles, maxFileSizeMb, allowedTypes]);

  const addFiles = (newFiles) => {
    if (!uploadsEnabled) {
      setStatus({ loading: false, success: false, error: 'Datei-Upload ist aktuell deaktiviert.' });
      return;
    }

    if (files.length >= maxFiles) {
      setStatus({ loading: false, success: false, error: `Maximal ${maxFiles} Dateien erlaubt.` });
      return;
    }

    const maxSize = maxFileSizeMb * 1024 * 1024;
    const valid = [];

    for (const file of newFiles) {
      const ext = file.name.split('.').pop().toLowerCase();
      if (!allowedTypes.includes(ext)) {
        setStatus({ loading: false, success: false, error: `Dateityp .${ext} ist nicht erlaubt.` });
        continue;
      }
      if (file.size > maxSize) {
        setStatus({
          loading: false,
          success: false,
          error: `Datei "${file.name}" überschreitet das Limit von ${maxFileSizeMb} MB.`,
        });
        continue;
      }
      valid.push(file);
    }

    setFiles((prev) => [...prev, ...valid].slice(0, maxFiles));
  };

  const removeFile = (index) => setFiles((prev) => prev.filter((_, i) => i !== index));

  const formatSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getFileIcon = (filename) => {
    const icons = {
      pdf: 'fas fa-file-pdf',
      doc: 'fas fa-file-word', docx: 'fas fa-file-word',
      png: 'fas fa-file-image', jpg: 'fas fa-file-image', jpeg: 'fas fa-file-image',
      zip: 'fas fa-file-archive',
    };
    return icons[filename.split('.').pop().toLowerCase()] || 'fas fa-file';
  };

  const validateForm = () => {
    const nextErrors = {};

    if (!formData.name.trim()) nextErrors.name = 'Bitte geben Sie einen Namen ein.';

    if (!formData.email.trim()) {
      nextErrors.email = 'Bitte geben Sie eine E-Mail-Adresse ein.';
    } else if (!EMAIL_REGEX.test(formData.email.trim())) {
      nextErrors.email = 'Bitte geben Sie eine gültige E-Mail-Adresse ein (z. B. name@domain.de).';
    }

    if (!formData.message.trim()) nextErrors.message = 'Bitte geben Sie eine Nachricht ein.';

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!validateForm()) {
      setStatus({ loading: false, success: false, error: 'Bitte korrigieren Sie die markierten Felder.' });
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
    } catch (error) {
      setStatus({ loading: false, success: false, error: error.message });
    }
  };

  const uploadBlocked = !uploadsEnabled || files.length >= maxFiles;
  const uploadHint = buildUploadHint(form.dropzoneHint, allowedTypes, maxFileSizeMb, maxFiles);

  return (
    <section id="contact" className="contact">
      <div className="container">
        <h2 className="section-title" data-aos="fade-right">{sectionTitle}</h2>

        <div className="contact-content">
          <div className="contact-info" data-aos="fade-right" data-aos-delay="100">
            <h3>{heading}</h3>
            <p>{subtext}</p>

            <div className="contact-details">
              <div className="contact-item"><i className="fas fa-map-marker-alt contact-icon"></i><strong>{info.address}</strong></div>
              <div className="contact-item"><i className="fas fa-phone contact-icon"></i><strong>{info.phone}</strong></div>
              <div className="contact-item"><i className="fas fa-envelope contact-icon"></i><strong>{info.email}</strong></div>
            </div>

            <div className="social-links">
              {socials.map((s, i) => (
                <a key={i} href={s.href} className="social-link"><i className={s.icon}></i></a>
              ))}
            </div>
          </div>

          <div data-aos="fade-left" data-aos-delay="200">
            <form onSubmit={handleSubmit} className="contact-form" noValidate>
              {status.success && <div className="alert alert-success">{form.successMsg}</div>}
              {status.error && <div className="alert alert-error">❌ {status.error}</div>}

              <div className="form-group">
                <label>{form.namePlaceholder}</label>
                <input type="text" name="name" value={formData.name} onChange={handleChange} aria-invalid={Boolean(errors.name)} />
                {errors.name && <div className="field-error">{errors.name}</div>}
              </div>

              <div className="form-group">
                <label>{form.emailPlaceholder}</label>
                <input type="email" name="email" value={formData.email} onChange={handleChange} aria-invalid={Boolean(errors.email)} />
                {errors.email && <div className="field-error">{errors.email}</div>}
              </div>

              <div className="form-group">
                <label>{form.subjectPlaceholder}</label>
                <input type="text" name="subject" value={formData.subject} onChange={handleChange} />
              </div>

              <div className="form-group">
                <label>{form.messagePlaceholder}</label>
                <textarea name="message" rows="4" value={formData.message} onChange={handleChange} aria-invalid={Boolean(errors.message)} />
                {errors.message && <div className="field-error">{errors.message}</div>}
              </div>

              {uploadsEnabled && (
                <div className="form-group">
                  <label>{form.uploadLabel}</label>
                  <div
                    className={`dropzone ${uploadBlocked ? 'disabled' : ''} ${isDragging ? 'dragging' : ''} ${files.length > 0 ? 'has-files' : ''}`}
                    onDragEnter={uploadBlocked ? undefined : handleDragEnter}
                    onDragLeave={uploadBlocked ? undefined : handleDragLeave}
                    onDragOver={uploadBlocked ? undefined : handleDragOver}
                    onDrop={uploadBlocked ? undefined : handleDrop}
                    onClick={() => !uploadBlocked && fileInputRef.current?.click()}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept={allowedTypes.map((ext) => `.${ext}`).join(',')}
                      onChange={(e) => addFiles(Array.from(e.target.files))}
                      style={{ display: 'none' }}
                      disabled={uploadBlocked}
                    />
                    <div className="dropzone-content">
                      <i className={`fas ${isDragging ? 'fa-cloud-download-alt' : 'fa-cloud-upload-alt'} dropzone-icon`}></i>
                      <p className="dropzone-text">{uploadBlocked ? `Maximal ${maxFiles} Dateien erreicht` : (isDragging ? form.dropzoneDragging : form.dropzoneText)}</p>
                      <span className="dropzone-hint">{uploadHint}</span>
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
                          <button type="button" className="file-remove" onClick={(ev) => { ev.stopPropagation(); removeFile(index); }}>
                            <i className="fas fa-times"></i>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button type="submit" className="btn btn-primary btn-full" disabled={status.loading}>
                {status.loading ? <><i className="fas fa-spinner fa-spin"></i> {form.sendingLabel}</> : <><i className="fas fa-paper-plane"></i> {form.submitLabel}</>}
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
};


function buildUploadHint(template, allowedTypes, maxFileSizeMb, maxFiles) {
  const fallback = `Allowed: ${allowedTypes.join(', ')} • max. ${maxFileSizeMb}MB • up to ${maxFiles} files`;
  if (!template || typeof template !== 'string') return fallback;

  return template
    .replace(/{{\s*types\s*}}/gi, allowedTypes.join(', '))
    .replace(/{{\s*maxSizeMb\s*}}/gi, String(maxFileSizeMb))
    .replace(/{{\s*maxFiles\s*}}/gi, String(maxFiles));
}

export default Contact;
