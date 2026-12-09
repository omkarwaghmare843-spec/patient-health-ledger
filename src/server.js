// Local development server:  npm run dev  ->  http://localhost:3000
const app = require('./app');

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
  console.log(`Patient Health Ledger running at http://localhost:${port}`);
});
