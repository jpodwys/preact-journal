var crypto = require('crypto'),
  algorithm = 'aes-256-ctr',
  IV_LENGTH = 16,
  // A 16-byte IV in hex, a colon, then the ciphertext in whole hex bytes (an odd digit makes the decipher throw).
  FORMAT = /^[0-9a-f]{32}:(?:[0-9a-f]{2})+$/;

function getKey() {
  var raw = process.env.AES_KEY;
  return crypto.createHash('sha256').update(raw).digest();
}

exports.encrypt = function(text){
  var iv = crypto.randomBytes(IV_LENGTH);
  var cipher = crypto.createCipheriv(algorithm, getKey(), iv);
  var crypted = cipher.update(text, 'utf8', 'hex');
  crypted += cipher.final('hex');
  return iv.toString('hex') + ':' + crypted;
}

// Returns null for anything encrypt did not produce, so a stale or tampered cookie reads as logged out
// (a 401 the client handles) rather than throwing, which express-jwt would turn into a 500.
exports.decrypt = function(text){
  if(typeof text !== 'string' || !FORMAT.test(text)) return null;
  var parts = text.split(':');
  var iv = Buffer.from(parts[0], 'hex');
  var decipher = crypto.createDecipheriv(algorithm, getKey(), iv);
  var dec = decipher.update(parts[1], 'hex', 'utf8');
  dec += decipher.final('utf8');
  return dec;
}
