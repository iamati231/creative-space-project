import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Editable } from '../sections/Editable';
import { useEditing } from '../sections/EditModeContext';
import type { SectionProps } from '../sections/types';
import { safeMediaSrc } from '../utils/safeUrl';
import ResponsiveImage from './ResponsiveImage';

/** The body of a post page: the section type `blog-post`. It has no element id, it is not a target of the navigation. */
const BlogPost: React.FC<SectionProps<'blog-post'>> = ({ content: post }) => {
  const navigate = useNavigate();
  const editing = useEditing();
  const words = String(post.content || post.excerpt || '').trim().split(/\s+/).filter(Boolean).length;
  const readingMinutes = Math.max(1, Math.round(words / 220));

  return (
    <article className="blog-article-card">
      <div className="blog-article-top">
        {/* Going back would leave the editor, and the unsaved edits with it. */}
        <button type="button" className="btn btn-secondary blog-back-btn" aria-disabled={editing || undefined} onClick={() => !editing && navigate(-1)}>← Zurück</button>
        <span className="blog-reading-time">{readingMinutes} Min. Lesezeit</span>
      </div>

      <h1 className="blog-article-title"><Editable path="title" placeholder="Titel">{post.title}</Editable></h1>

      <div className="blog-meta">
        <span><Editable path="date" placeholder="Datum">{post.date}</Editable></span>
        <span className="blog-separator">·</span>
        <span><Editable path="author" placeholder="Autor">{post.author}</Editable></span>
      </div>

      {/* A post may have no picture: an <img> without a source shows as broken. */}
      {safeMediaSrc(post.image) && (
        <div className="blog-hero-image-wrap">
          <ResponsiveImage
            src={post.image}
            alt={post.title as string}
            priority
            aspectRatio="16 / 9"
            className="blog-hero-image"
          />
        </div>
      )}

      <div className="blog-article-content">
        <Editable path="content" placeholder="Beitragstext" multiline>{post.content || post.excerpt}</Editable>
      </div>
    </article>
  );
};

export default BlogPost;
