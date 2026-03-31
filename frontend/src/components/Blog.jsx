import React from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../context/ContentContext';
import { slugify } from '../utils/slug';

const Blog = () => {
  const content = useContent();
  const { sectionTitle, posts, readMoreLabel } = content.blog;

  return (
    <section id="blog" className="blog">
      <div className="container">
        <h2 className="section-title" data-aos="fade-right">{sectionTitle}</h2>

        <div className="blog-grid">
          {posts.map((post, index) => {
            const slug = slugify(post.title || `post-${index}`);
            return (
              <div
                key={slug}
                className="blog-card"
                data-aos="fade-up"
                data-aos-delay={index * 100}
              >
                <img src={post.image} alt={post.title} />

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

        <div style={{ marginTop: '1.5rem', textAlign: 'center' }}>
          <Link to="/blog" className="btn btn-secondary">Mehr Blog & News</Link>
        </div>

      </div>
    </section>
  );
};

export default Blog;
