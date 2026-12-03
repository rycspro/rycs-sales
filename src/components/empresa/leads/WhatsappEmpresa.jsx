import { useState } from "react";
import CaixaCanal from "./CaixaCanal.jsx";
import ConectarEvolution from "../../vendedor/ConectarEvolution.jsx";

// WhatsApp da empresa: o número dela conectado por QR Code (mesma conexão do
// WhatsApp pessoal do profissional) e, abaixo, a caixa com as conversas do
// número da empresa e as dos profissionais com os leads dela, para acompanhar.
export default function WhatsappEmpresa({ aviso, ...caixa }) {
  const [versao, setVersao] = useState(0);
  return (
    <>
      <ConectarEvolution papel="empresa" aviso={aviso} recarregarInfo={() => setVersao((v) => v + 1)} />
      <CaixaCanal key={versao} canal="whatsapp" incluirEvolution aviso={aviso} {...caixa} />
    </>
  );
}
