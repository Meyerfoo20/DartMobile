// ===== Nycklarna till Firebase =====
// Värdena är gjorda för att ligga öppet i en webbsida.
const FIREBASE = {
  klar: true, // false döljer konto, vänner och öppna matcher
  apiKey: "AIzaSyD9lV0PgIrUiO_bUYafXS2iXOL0LWJ176U",
  authDomain: "treble-7ba8f.firebaseapp.com",
  databaseURL: "https://treble-7ba8f-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "treble-7ba8f",
  appId: "1:212996301859:web:160bd6889f95ccf2267d96",
};

// Notiser när appen är stängd. server: adressen till notisservern. Tom döljer notiserna.
// nyckel är den öppna halvan. Den hemliga ligger bara hos servern.
const NOTIS = {
  server: "https://treble-notiser.meyerfoo20-brewcoff.workers.dev/",
  nyckel: "BJyYWK1TdsdTQExfbWrwOVVUL_-OIXiH5eHxjLaFZO7NkffHxDNUqOl6I_kUY8UPmDISF_41C9fgQq7BcJZFFLg",
};
