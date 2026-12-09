import React from 'react';
import { useNavigate } from 'react-router-dom';
import type { SectionProps } from '../sections/types';
import ResponsiveImage from './ResponsiveImage';

/** The body of a post page: the section type `blog-post`. It has no element id, it is not a target of the navigation. */
const BlogPost: React.FC<SectionProps<'blog-post'>> = ({ content: post }) => {
  const navigate = useNavigate();
  const words = String(post.content || post.excerpt || '').trim().split(/\s+/).filter(Boolean).length;
  const readingMinutes = Math.max(1, Math.round(words / 220));

  return (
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
          alt={post.title as string}
          priority
          aspectRatio="16 / 9"
          className="blog-hero-image"
        />
      </div>

      <div className="blog-article-content">
        {post.content || post.excerpt}
      </div>
    </article>
  );
};

export default BlogPost;
