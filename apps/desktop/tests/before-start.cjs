const { app } = require('electron')

app.setPath('documents', process.env.TEST_DOCUMENTS)
module.exports = [globalThis.performance, globalThis.Response]
