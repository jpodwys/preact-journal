module.exports = function (config) {
  config.set({
    basePath: '.', files: ['test/bundle.spec.js', 'test/bundle.spec.css'], frameworks: ['mocha', 'chai', 'sinon'],
    browsers: ['ChromeHeadless'], reporters: ['mocha'], singleRun: true
  });
};
