// Vercel Web Analytics - Official Implementation
// Based on https://vercel.com/docs/analytics/quickstart

(function() {
  // Check if we're in a browser environment
  if (typeof window === 'undefined') return;
  
  // Initialize the va function and queue for analytics events
  window.va = window.va || function() {
    (window.vaq = window.vaq || []).push(arguments);
  };
  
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
  
  // Only inject analytics in production
  if (mode !== 'production') {
    console.log('[Vercel Web Analytics] Development mode detected - analytics disabled');
    return;
  }
  
  // Check if script is already loaded
  const scriptSrc = 'https://va.vercel-scripts.com/v1/script.debug.js';
  if (document.querySelector(`script[src*="${scriptSrc}"]`)) {
    return;
  }
  
  // Create and inject the analytics script
  const script = document.createElement('script');
  script.src = scriptSrc;
  script.defer = true;
  script.setAttribute('data-mode', mode);
  
  script.onerror = function() {
    console.warn('[Vercel Web Analytics] Failed to load analytics script. Please check if Web Analytics is enabled in your Vercel project dashboard.');
  };
  
  script.onload = function() {
    console.log('[Vercel Web Analytics] Successfully loaded and tracking pageviews');
  };
  
  document.head.appendChild(script);
})();
