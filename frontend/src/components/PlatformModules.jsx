import React from 'react';

const PlatformModules = ({ profile }) => {
  if (!profile) {
    return null;
  }

  const focus = profile.productScope?.focus || [];

  return (
    <section id="platform" className="services">
      <div className="container">
        <h2 className="section-title" data-aos="fade-right">
          Plattform-Fahrplan: {profile.platformName}
        </h2>

        {focus.length > 0 && (
          <div style={{ marginBottom: '1.5rem' }}>
            <p style={{ fontWeight: 600, marginBottom: '0.5rem' }}>Produktfokus</p>
            <ul style={{ opacity: 0.9, paddingLeft: '1.25rem' }}>
              {focus.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="services-grid">
          {(profile.modules || []).map((module) => (
            <article key={module.key} className="service-card" data-aos="fade-up">
              <h3>{module.title}</h3>
              <p>{module.description}</p>
              <p style={{ marginTop: '0.75rem', fontWeight: 600 }}>
                Status: <span style={{ textTransform: 'uppercase' }}>{module.status}</span>
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};

export default PlatformModules;
