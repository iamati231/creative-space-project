import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useContent } from '../context/ContentContext';
import { slugify } from '../utils/slug';

const BlogDetailPage = () => {
  const { slug } = useParams();
  const content = useContent();
  const post = content.blog.posts.find((p, index) => slugify(p.title || `post-${index}`) === slug);

  if (!post) {
    return (
      <section className="blog" style={{ paddingTop: '120px' }}>
        <div className="container">
          <h1>Artikel nicht gefunden</h1>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <Link to="/" className="btn btn-secondary">Zur Startseite</Link>
            <Link to="/blog" className="btn btn-primary">Zur Blogübersicht</Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="blog" style={{ paddingTop: '120px' }}>
      <div className="container" style={{ maxWidth: '900px' }}>
        <nav style={{ marginBottom: '1rem', fontSize: '0.95rem', color: 'var(--text-muted)' }}>
          <Link to="/">Startseite</Link> / <Link to="/blog">Blog</Link> / <span>{post.title}</span>
        </nav>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
          <Link to="/" className="btn btn-secondary">← Zur Startseite</Link>
          <Link to="/blog" className="btn btn-primary">Mehr Blog & News</Link>
        </div>

        <h1 className="section-title" style={{ marginTop: '1rem' }}>{post.title}</h1>
        <p className="blog-meta"><span>{post.date}</span> · <span>{post.author}</span></p>
        <img src={post.image} alt={post.title} style={{ width: '100%', borderRadius: '12px', margin: '1rem 0 2rem' }} />
        <div style={{ fontSize: '1.1rem', lineHeight: 1.8, whiteSpace: 'pre-wrap' }}>
          {post.content || post.excerpt}
        </div>
      </div>
    </section>
  );
};

export default BlogDetailPage;
