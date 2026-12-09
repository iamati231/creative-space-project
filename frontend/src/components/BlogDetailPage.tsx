import React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useContent } from '../context/ContentContext';
import { slugify } from '../utils/slug';
import ResponsiveImage from './ResponsiveImage';

const BlogDetailPage: React.FC = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const content = useContent() as any;
  const posts = content.blog?.posts || [];
  const post = posts.find((p: any, index: number) => slugify(p.title || `post-${index}`) === slug);
  const relatedPosts = posts.filter((candidate: any) => candidate.title !== post?.title).slice(0, 3);
  const words = String(post?.content || post?.excerpt || '').trim().split(/\s+/).filter(Boolean).length;
  const readingMinutes = Math.max(1, Math.round(words / 220));

  if (!post) {
    return (
      <section className="blog" style={{ paddingTop: '120px' }}>
        <div className="container">
          <h1>Artikel nicht gefunden</h1>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <Link to="/" className="btn btn-primary">Zur Startseite</Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="blog-detail-page">
      <div className="container blog-detail-container">
        <nav className="blog-breadcrumb">
          <Link to="/">Startseite</Link> <span>/</span> <Link to="/blog">Blog</Link> <span>/</span> <span>{post.title}</span>
        </nav>

        <article className="blog-article-card">
          <div className="blog-article-top">
            <button type="button" className="btn btn-secondary blog-back-btn" onClick={() => navigate(-1)}>← Zurück</button>
            <span className="blog-reading-time">{readingMinutes} Min. Lesezeit</span>
          </div>

          <h1 className="blog-article-title">{post.title}</h1>

          <div className="blog-meta">
            <span>{post.date}</span>
            <span className="blog-separator">·</span>
            <span>{post.author}</span>
          </div>

          <div className="blog-hero-image-wrap">
            <ResponsiveImage
              src={post.image}
              alt={post.title}
              priority
              aspectRatio="16 / 9"
              className="blog-hero-image"
            />
          </div>

          <div className="blog-article-content">
            {post.content || post.excerpt}
          </div>
        </article>

        <div className="blog-related">
          <h2>Mehr aus dem Blog</h2>
          <div className="blog-related-grid">
            {relatedPosts.map((related: any, index: number) => {
              const relatedSlug = slugify(related.title || `post-${index}`);
              return (
                <Link key={relatedSlug} to={`/blog/${relatedSlug}`} className="blog-related-card">
                  <ResponsiveImage src={related.image} alt={related.title} width={92} height={70} />
                  <div>
                    <p className="blog-related-meta">{related.date} · {related.author}</p>
                    <h3>{related.title}</h3>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};

export default BlogDetailPage;
