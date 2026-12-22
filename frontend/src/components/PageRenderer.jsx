import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import api from '../services/api';

/**
 * Renders a CMS page fetched from /api/pages/{slug}.
 * Used in multi-page and hybrid mode (issue #42).
 */
export default function PageRenderer() {
  const { slug } = useParams();
  const [page, setPage] = useState(undefined); // undefined = loading, null = not found

  useEffect(() => {
    setPage(undefined);
    api.fetchPage(slug).then(setPage);
  }, [slug]);

  if (page === undefined) return null;
  if (page === null) return <main style={{ padding: '4rem', textAlign: 'center' }}><h1>404 – Seite nicht gefunden</h1></main>;

  return (
    <main>
      <h1>{page.title}</h1>
      {/* shortcut: sections not rendered yet, full rendering lands with the cutover (issue #33) */}
    </main>
  );
}
