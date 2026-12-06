var bcrypt = require('bcryptjs');

// Compared against when the username does not exist, so an unknown username takes as long to refuse as a wrong
// password and response timing does not reveal which usernames exist. Same cost as createAccount's hashes.
var DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

module.exports = function(User){
  var self = this;

  self.attemptLogin = function({body, query, user}){
    return new Promise(function (resolve, reject){
      // A missing or non-string username or password would make Sequelize or bcrypt throw, which answers with a 500.
      // Refuse it like any other bad login. This does not depend on whether the username exists, so it leaks nothing.
      var valid = v => typeof v === 'string' && v.length > 0;
      if(!valid(body.username) || !valid(body.password)) return reject({status: 400, message: 'Invalid username/password combination'});
      User.getUserByUsername(body.username).then(function (user){
        bcrypt.compare(body.password, user ? user.password : DUMMY_HASH, function (err, res){
          if(err) return reject({status: 500, message: err});
          if(!user || !res) return reject({status: 400, message: 'Invalid username/password combination'});
          var output = {id: user.id, username: user.username};
          return resolve(output);
        });
      }, function (err){
        return reject({status: 500, message: err});
      });
    });
  }

  self.logout = function(){

  }

  self.createAccount = function({body, query, user}){
    var user = body;
    return new Promise(function (resolve, reject){
      if(!body.username || !body.password) reject({status: 400, message: 'Username and password are both required'});
      // if(!) username and password should both be several characters minimum
      User.getUserByUsername(body.username).then(function (user){
        if(user) return reject({status: 409, message: 'Username ' + body.username + ' is taken. Please try another.'});
        bcrypt.genSalt(10, function (err, salt){
          bcrypt.hash(body.password, salt, function (err, hash){
            var userData = {username: body.username, password: hash};
            User.createUser(userData).then(function (user){
              if(!user) return reject({status: 500, message: 'Failed to created account'});
              var output = {id: user.id, username: user.username};
              return resolve(output);
            }, function (err){
              return reject({status: 500, message: err});
            });
          });
        });
      }, function (err){
        return reject({status: 500, message: err});
      });
    });
  }

  self.updateAccount = function({body, query, user}){
    // Make sure the current user is the correct user
    // return User.update(
    //   {
    //     username: body.username,
    //     password: body.password
    //   },{
    //     where: {id: body.id}
    //   }
    // );
  }

  self.deleteAccount = function({body, query, user}){
    // Make sure the current user is the correct user
    // return User.destroy({
    //   where: {id: body.id}
    // });
  }

  self.getUserCount = function({body, query, user}){
    return new Promise(function (resolve, reject){
      User.getUserCount().then(function (total){
        return resolve(total);
      }, function (err){
        return reject({status: 500, message: err});
      });
    });
  }
}
