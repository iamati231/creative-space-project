import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useContent } from '../context/ContentContext';
import { slugify } from '../utils/slug';
import { safeMediaSrc } from '../utils/safeUrl';
import { SectionRenderer } from '../sections/SectionRenderer';
import ResponsiveImage from './ResponsiveImage';

const BlogDetailPage: React.FC = () => {
  const { slug } = useParams();
  const content = useContent() as any;
  const { langOf = () => 'de' } = content;
  const { i18n } = useTranslation('ui');
  const uiLang = (i18n.resolvedLanguage || i18n.language || 'de').split('-')[0];
  const posts = content.blog?.posts || [];
  const postIndex = posts.findIndex((p: any, i: number) => slugify(p.title || `post-${i}`) === slug);
  const post = posts[postIndex] ?? null;
  const relatedPosts = posts.filter((candidate: any) => candidate.title !== post?.title).slice(0, 3);
  const postLang = post ? langOf(`content.blog.posts.${postIndex}.title`) : uiLang;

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

        <div lang={postLang !== uiLang ? postLang : undefined}>
          <SectionRenderer type="blog-post" variant="default" content={post} />
        </div>

        <div className="blog-related">
          <h2>Mehr aus dem Blog</h2>
          <div className="blog-related-grid">
            {relatedPosts.map((related: any, index: number) => {
              const relatedSlug = slugify(related.title || `post-${index}`);
              return (
                <Link key={relatedSlug} to={`/blog/${relatedSlug}`} className="blog-related-card">
                  {safeMediaSrc(related.image) && <ResponsiveImage src={related.image} alt={related.title} width={92} height={70} />}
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
