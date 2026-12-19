import "./services/api";

const app = document.querySelector<HTMLDivElement>("#app");

if (!app) {
  throw new Error("Missing #app mount element");
}

app.textContent = "Ooty";
