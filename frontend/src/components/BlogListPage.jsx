import React from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../context/ContentContext';
import { slugify } from '../utils/slug';

const BlogListPage = () => {
  const content = useContent();
  const { sectionTitle, posts, readMoreLabel } = content.blog;

  return (
    <section className="blog-page">
      <div className="container">
        <div className="blog-page-header">
          <p className="blog-page-kicker">Insights & Trends</p>
          <h1 className="section-title">{sectionTitle}</h1>
          <p className="blog-page-subtitle">Aktuelle Impulse zu UX, Design, Performance und digitalen Produkten.</p>
        </div>
        <div className="blog-grid">
          {posts.map((post, index) => {
            const slug = slugify(post.title || `post-${index}`);
            return (
              <article key={slug} className="blog-card">
                <img src={post.image} alt={post.title} />
                <div className="blog-content">
                  <div className="blog-meta">
                    <span className="blog-date">{post.date}</span>
                    <span className="blog-separator">·</span>
                    <span className="blog-author">{post.author}</span>
                  </div>
                  <h3>{post.title}</h3>
                  <p>{post.excerpt}</p>
                  <Link to={`/blog/${slug}`} className="blog-link">{readMoreLabel || 'Mehr lesen'}</Link>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default BlogListPage;
