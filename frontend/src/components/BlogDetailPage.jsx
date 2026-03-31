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
          <Link to="/blog" className="btn btn-primary">Zur Blogübersicht</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="blog" style={{ paddingTop: '120px' }}>
      <div className="container" style={{ maxWidth: '900px' }}>
        <Link to="/blog" className="blog-link">← Zurück zur Übersicht</Link>
        <h1 className="section-title" style={{ marginTop: '1rem' }}>{post.title}</h1>
        <p className="blog-meta"><span>{post.date}</span> · <span>{post.author}</span></p>
        <img src={post.image} alt={post.title} style={{ width: '100%', borderRadius: '12px', margin: '1rem 0 2rem' }} />
        <p style={{ fontSize: '1.1rem', lineHeight: 1.8 }}>{post.excerpt}</p>
      </div>
    </section>
  );
};

export default BlogDetailPage;
