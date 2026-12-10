import React from 'react';
import { Link } from 'react-router-dom';
import { useBlogPosts } from '../sections/useBlogPosts';
import { slugify } from '../utils/slug';
import ResponsiveImage from './ResponsiveImage';
import SectionStatus from './SectionStatus';
import type { SectionProps } from '../sections/types';

const Blog: React.FC<SectionProps<'blog'>> = ({ content, anchor = 'blog' }) => {
  const { sectionTitle, readMoreLabel } = content;
  const { posts, loading: isLoading } = useBlogPosts();

  return (
    <section id={anchor} className="blog">
      <div className="container">
        <h2 className="section-title" data-aos="fade-right">{sectionTitle}</h2>

        <SectionStatus
          loading={Boolean(isLoading)}
          empty={!isLoading && posts.length === 0}
          emptyLabel="Noch keine Blogbeiträge veröffentlicht."
        />

        {!isLoading && posts.length > 0 && (
        <div className="blog-grid">
          {posts.map((post: any, index: number) => {
            const slug = slugify(post.title || `post-${index}`);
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
                  <h3>{post.title}</h3>
                  <p>{post.excerpt}</p>
                  <Link to={`/blog/${slug}`} className="blog-link">{readMoreLabel}</Link>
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
