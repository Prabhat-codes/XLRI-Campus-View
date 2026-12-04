// Vercel Web Analytics - Vanilla JS Integration
// This script injects the Vercel Analytics tracking code
(function() {
  // Check if we're in a browser environment
  if (typeof window === 'undefined') return;
  
  // Initialize the queue for analytics events
  if (!window.va) {
    window.va = function a(...params) {
      if (!window.vaq) window.vaq = [];
      window.vaq.push(params);
    };
  }
  
  // Detect environment (production vs development)
  function detectEnvironment() {
    try {
      const hostname = window.location.hostname;
      // Consider localhost and common dev domains as development
      if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.includes('.local')) {
        return 'development';
      }
    } catch (e) {
      // Ignore errors
    }
    return 'production';
  }
  
  const mode = detectEnvironment();
  window.vam = mode;
  
  // Only inject analytics in production
  if (mode !== 'production') {
    console.log('[Vercel Web Analytics] Development mode detected - analytics disabled');
    return;
  }
  
  // Check if script is already loaded
  const src = 'https://va.vercel-scripts.com/v1/script.js';
  if (document.head.querySelector(`script[src*="${src}"]`)) {
    return;
  }
  
  // Create and inject the analytics script
  const script = document.createElement('script');
  script.src = src;
  script.defer = true;
  script.onerror = () => {
    console.log('[Vercel Web Analytics] Failed to load analytics script. Please check if analytics is enabled in your Vercel dashboard.');
  };
  
  document.head.appendChild(script);
})();
