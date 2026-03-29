import React, { useEffect, useState } from 'react';
import AOS from 'aos';
import 'aos/dist/aos.css';
import Header from './components/Header';
import About from './components/About';
import Services from './components/Services';
import Portfolio from './components/Portfolio';
import Blog from './components/Blog';
import Contact from './components/Contact';
import Footer from './components/Footer';
import PlatformModules from './components/PlatformModules';
import { fetchPlatformProfile } from './services/platformApi';
import './App.css';
import './index.css';

function App() {
  const [platformProfile, setPlatformProfile] = useState(null);

  useEffect(() => {
    AOS.init({
      duration: 800,
      offset: 100,
      once: true,
      easing: 'ease-out-cubic',
    });
  }, []);

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const profile = await fetchPlatformProfile();
        setPlatformProfile(profile);
      } catch (error) {
        console.warn('Plattform-Profil konnte nicht geladen werden:', error.message);
      }
    };

    loadProfile();
  }, []);

  const scrollToSection = (id) => {
    document.querySelector(id)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  };

  return (
    <div className="App">
      <Header />

      <section id="home" className="hero" data-aos="fade">
        <div className="container">
          <div className="hero-content" data-aos="fade-up" data-aos-delay="200">
            <h1 data-aos="fade-up" data-aos-delay="400" style={{fontSize: '3.5rem', marginBottom: '1.5rem', lineHeight: 1.1}}>
              Wir gestalten digitale Erlebnisse, die begeistern
            </h1>
            <p data-aos="fade-up" data-aos-delay="500" style={{fontSize: '1.2rem', opacity: 0.9, marginBottom: '2.5rem'}}>
              Innovative Webdesigns und kreative Lösungen für Ihr Unternehmen.
            </p>
            <div style={{display: 'flex', gap: '1rem', flexWrap: 'wrap'}} data-aos="fade-up" data-aos-delay="600">
              <button
                className="btn btn-primary"
                onClick={() => scrollToSection('#contact')}
              >
                Kontakt aufnehmen
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => scrollToSection('#portfolio')}
              >
                Portfolio entdecken
              </button>
            </div>
          </div>
        </div>
      </section>

      <PlatformModules profile={platformProfile} />
      <About />
      <Services />
      <Portfolio />
      <Blog />
      <Contact />
      <Footer />
    </div>
  );
}

export default App;
