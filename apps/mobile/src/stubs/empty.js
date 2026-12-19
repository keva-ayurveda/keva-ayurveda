// Stand-in for modules the app never calls (see metro.config.js).
module.exports = function unavailable() {
  throw new Error('This module is not available in the mobile app.');
};
