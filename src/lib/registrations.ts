// Everything the company registers lives under one menu item, "Cadastros" (owner decision 25/09/2026): the side menu lists
// these entries under it and the hub page shows them as cards. Clients stay a separate item (daily work, not setup).
export type Registration = { href: string; label: string; hint: string; teamOnly?: boolean; financeOnly?: boolean }

export const REGISTRATIONS: Registration[] = [
  { href: '/app/comercial/instituicoes', label: 'Bancos', hint: 'Bancos com que a empresa trabalha, IR retido na fonte e se paga imposto (pelas tabelas).' },
  { href: '/app/comercial/convenios', label: 'Convênios', hint: 'Convênios nacionais habilitados e convênios próprios.' },
  { href: '/app/comercial/origens', label: 'Promotoras parceiras', hint: 'Masters, promotoras e correspondentes por onde a empresa também digita.' },
  { href: '/app/comercial/tipos-contrato', label: 'Tipos de contrato', hint: 'Novo, Refinanciamento, Portabilidade e tipos próprios.' },
  { href: '/app/comercial/tabelas', label: 'Tabelas', hint: 'Tabelas de comissão, versões, condições e importação.' },
  { href: '/app/comercial/grupos', label: 'Grupos de vendedores', hint: 'Corretor, Parceiro, Balcão...: a regra de repasse de cada tipo de vendedor.' },
  { href: '/app/cadastros/filiais', label: 'Matriz e filiais', hint: 'Cadastre filiais e consulte os vendedores de cada unidade.', teamOnly: true },
  { href: '/app/cadastros/vendedores', label: 'Vendedores', hint: 'Cada vendedor, o grupo dele e a categoria PF/PJ/SUB.' },
  { href: '/app/cadastros/usuarios-bancos', label: 'Usuários nos bancos', hint: 'O login de cada vendedor em cada banco e o certificado; a importação usa o login para achar o vendedor.' },
  { href: '/app/cadastros/documentos-banco', label: 'Documentos por banco', hint: 'O que cada banco e convênio pede de documento: vira o checklist da proposta.' },
  { href: '/app/comercial/fatores', label: 'Fatores', hint: 'Fatores diários e fixos usados nas simulações.' },
  { href: '/app/cadastros/pessoas', label: 'Pessoas e fornecedores', hint: 'Vínculos, contas e favorecidos por finalidade.', financeOnly: true },
  { href: '/app/cadastros/recebedores-pix', label: 'Recebedores do Pix', hint: 'Quem é quem nos Pix enviados, para a baixa automática das contas a pagar.', financeOnly: true },
  { href: '/app/equipe', label: 'Equipe', hint: 'Quem acessa o sistema, convites e o papel de cada pessoa.', teamOnly: true },
]

// Pages that belong to the Cadastros section (the menu item stays highlighted and open on them).
export const REGISTRATION_SECTIONS = ['/app/cadastros', '/app/comercial', '/app/equipe']
