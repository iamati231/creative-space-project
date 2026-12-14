import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useBlogPosts } from '../sections/useBlogPosts';
import { slugify } from '../utils/slug';
import ResponsiveImage from './ResponsiveImage';
import SectionStatus from './SectionStatus';
import { useContent } from '../context/ContentContext';
import type { SectionProps } from '../sections/types';

const Blog: React.FC<SectionProps<'blog'>> = ({ content, anchor = 'blog' }) => {
  const { sectionTitle, readMoreLabel } = content;
  const { posts, loading: isLoading } = useBlogPosts();
  const { langOf = () => 'de' } = useContent() as any;
  const { i18n } = useTranslation('ui');
  const uiLang = (i18n.resolvedLanguage || i18n.language || 'de').split('-')[0];
  const titleLang = langOf('content.blog.sectionTitle');
  const readMoreLang = langOf('content.blog.readMoreLabel');

  return (
    <section id={anchor} className="blog">
      <div className="container">
        <h2 className="section-title" lang={titleLang !== uiLang ? titleLang : undefined} data-aos="fade-right">{sectionTitle}</h2>

        <SectionStatus
          loading={Boolean(isLoading)}
          empty={!isLoading && posts.length === 0}
          emptyLabel="Noch keine Blogbeiträge veröffentlicht."
        />

        {!isLoading && posts.length > 0 && (
        <div className="blog-grid">
          {posts.map((post: any, index: number) => {
            const slug = slugify(post.title || `post-${index}`);
            const postTitleLang = langOf(`content.blog.posts.${index}.title`);
            const excerptLang = langOf(`content.blog.posts.${index}.excerpt`);
            return (
              <div
                key={slug}
                className="blog-card"
                data-aos="fade-up"
                data-aos-delay={index * 100}
              >
                <ResponsiveImage src={post.image} alt={post.title} aspectRatio="16 / 9" />

                <div className="blog-content">
                  <div className="blog-meta">
                    <span className="blog-date">{post.date}</span>
                    <span className="blog-separator">·</span>
                    <span className="blog-author">{post.author}</span>
                  </div>
                  <h3 lang={postTitleLang !== uiLang ? postTitleLang : undefined}>{post.title}</h3>
                  <p lang={excerptLang !== uiLang ? excerptLang : undefined}>{post.excerpt}</p>
                  <Link to={`/blog/${slug}`} className="blog-link" lang={readMoreLang !== uiLang ? readMoreLang : undefined}>{readMoreLabel}</Link>
                </div>
              </div>
            );
          })}
        </div>
        )}
      </div>
    </section>
  );
};

export default Blog;
