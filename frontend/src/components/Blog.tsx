import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useBlogPosts } from '../sections/useBlogPosts';
import { slugify } from '../utils/slug';
import { safeMediaSrc } from '../utils/safeUrl';
import ResponsiveImage from './ResponsiveImage';
import SectionStatus from './SectionStatus';
import { useContent } from '../context/ContentContext';
import { Editable } from '../sections/Editable';
import type { SectionProps } from '../sections/types';

const Blog: React.FC<SectionProps<'blog'>> = ({ content, variant, anchor = 'blog' }) => {
  const { sectionTitle, readMoreLabel } = content;
  const { posts, loading: isLoading } = useBlogPosts();
  const { langOf = () => 'de', rootLang } = useContent() as any;
  const { i18n } = useTranslation('ui');
  // The language around the texts: the UI's, or on a CMS page that of its content. A text in another one is marked.
  const around = rootLang ?? (i18n.resolvedLanguage || i18n.language || 'de').split('-')[0];
  const titleLang = langOf('content.blog.sectionTitle');
  const readMoreLang = langOf('content.blog.readMoreLabel');

  const renderCard = (post: any, index: number, className: string) => {
    const slug = slugify(post.title || `post-${index}`);
    const postTitleLang = langOf(`content.blog.posts.${index}.title`);
    const excerptLang = langOf(`content.blog.posts.${index}.excerpt`);
    return (
      <div key={slug} className={className} data-aos="fade-up" data-aos-delay={index * 100}>
        {safeMediaSrc(post.image) && <ResponsiveImage src={post.image} alt={post.title} lang={postTitleLang !== around ? postTitleLang : undefined} aspectRatio="16 / 9" />}
        <div className="blog-content">
          <div className="blog-meta">
            <span className="blog-date">{post.date}</span>
            <span className="blog-separator">·</span>
            <span className="blog-author">{post.author}</span>
          </div>
          <h3 lang={postTitleLang !== around ? postTitleLang : undefined}>{post.title}</h3>
          <p lang={excerptLang !== around ? excerptLang : undefined}>{post.excerpt}</p>
          <Link to={`/blog/${slug}`} className="blog-link" lang={readMoreLang !== around ? readMoreLang : undefined}><Editable path="readMoreLabel" placeholder="Linktext">{readMoreLabel}</Editable></Link>
        </div>
      </div>
    );
  };

  const heading = <h2 className="section-title" lang={titleLang !== around ? titleLang : undefined} data-aos="fade-right"><Editable path="sectionTitle" placeholder="Abschnittstitel">{sectionTitle}</Editable></h2>;
  const status = <SectionStatus loading={Boolean(isLoading)} empty={!isLoading && posts.length === 0} emptyLabel="Noch keine Blogbeiträge veröffentlicht." />;

  if (variant === 'magazine') {
    const [first, ...rest] = posts;
    return (
      <section id={anchor} className="blog blog--magazine">
        <div className="container">
          {heading}
          {status}
          {!isLoading && posts.length > 0 && (
            <div className="blog-magazine">
              {renderCard(first, 0, 'blog-card blog-magazine__feature')}
              {rest.length > 0 && (
                <div className="blog-magazine__grid">
                  {rest.map((post: any, i: number) => renderCard(post, i + 1, 'blog-card'))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    );
  }

  if (variant === 'featured') {
    const [first, ...rest] = posts;
    return (
      <section id={anchor} className="blog blog--featured">
        <div className="container">
          {heading}
          {status}
          {!isLoading && posts.length > 0 && (
            <>
              {renderCard(first, 0, 'blog-card blog-featured__hero')}
              {rest.length > 0 && (
                <ul className="blog-featured__list">
                  {rest.map((post: any, i: number) => {
                    const slug = slugify(post.title || `post-${i + 1}`);
                    const postTitleLang = langOf(`content.blog.posts.${i + 1}.title`);
                    return (
                      <li key={slug} className="blog-featured__item">
                        <Link to={`/blog/${slug}`} lang={postTitleLang !== around ? postTitleLang : undefined}>{post.title}</Link>
                        <span className="blog-date">{post.date}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      </section>
    );
  }

  // default: uniform grid
  return (
    <section id={anchor} className="blog">
      <div className="container">
        {heading}
        {status}
        {!isLoading && posts.length > 0 && (
          <div className="blog-grid">
            {posts.map((post: any, index: number) => renderCard(post, index, 'blog-card'))}
          </div>
        )}
      </div>
    </section>
  );
};

export default Blog;
