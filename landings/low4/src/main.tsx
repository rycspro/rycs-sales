import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Landing } from "./components/landing/Landing";
import "./styles.css";

// Imagem ainda não enviada: esconde em vez de mostrar ícone quebrado.
document.addEventListener("error", (e) => {
  const el = e.target as HTMLElement;
  if (el?.tagName === "IMG") el.style.visibility = "hidden";
}, true);

createRoot(document.getElementById("root")!).render(<StrictMode><Landing /></StrictMode>);
