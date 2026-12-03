# Plano de Desenvolvimento em Sprints - LaterBox (MVP)

## Visao Geral

O **LaterBox** é uma ferramenta pessoal para resolver o acúmulo de abas abertas no navegador do trabalho. Com um clique na extensão, você envia o vídeo para a nuvem e fecha a aba; em casa, acessa uma plataforma web limpa para assistir com calma.

### Stack Definida

- **Banco de Dados e Autenticacao:** Supabase (PostgreSQL + Supabase Auth + RLS).
- **Extensao (Captura):** Chrome/Edge Extension (Manifest V3) em HTML, CSS e JavaScript puro.
- **Plataforma Web (Visualizacao):** HTML, CSS e JavaScript puro (sem etapa de build, usando `@supabase/supabase-js` via CDN).

### Estrutura de Pastas Planejada

```text
laterbox/
├── sql/
│   └── schema.sql          # Script SQL da tabela videos e politicas RLS
├── extension/
│   ├── manifest.json       # Configuracao Manifest V3
│   ├── popup.html          # Interface da extensao (Login e Captura)
│   ├── popup.css           # Estilos do popup
│   └── popup.js            # Logica de Auth, captura da aba e envio ao Supabase
├── web/
│   ├── index.html          # Interface da plataforma de casa
│   ├── styles.css          # Layout responsivo em dark mode e cards
│   └── app.js              # Logica de Auth, filtros, player modal e CRUD
├── PLANO_SPRINTS.md        # Este documento
└── README.md               # Guia de configuracao e uso
```

---

## Sprint 1 - Fundacao, Banco de Dados e Autenticacao

**Objetivo:** Deixar o backend pronto no Supabase com segurança por usuário (RLS) antes de escrever o código do cliente.

### Tarefas

1. Criar o projeto gratuito no painel do Supabase.
2. Atualizar o arquivo `sql/schema.sql` para incluir:
   - Coluna `user_id` (`uuid`, referência a `auth.users(id)`).
   - Índices para busca por `user_id`, `watched` e `created_at`.
   - Políticas de Row Level Security (RLS) permitindo `SELECT`, `INSERT`, `UPDATE` e `DELETE` apenas quando `auth.uid() = user_id`.
3. Executar o `schema.sql` no SQL Editor do Supabase.
4. Criar o usuário pessoal em **Authentication > Users** e desativar novos cadastros públicos (*Allow new users to sign up = OFF*).
5. Anotar `Project URL` e `anon public key` do Supabase.

### Criterio de Pronto

- Tabela `videos` criada com RLS ativo.
- Usuário pessoal criado e bloqueio de novos cadastros ativado.

---

## Sprint 2 - Extensao do Navegador (Captura no Trabalho)

**Objetivo:** Permitir salvar qualquer vídeo em poucos segundos direto da barra do navegador e fechar a aba.

### Tarefas

1. Criar `extension/manifest.json` (Manifest V3) com permissões `activeTab` e `storage`.
2. Criar tela de configuração inicial (URL e Anon Key do Supabase salvas no `chrome.storage.local`, editável via ícone de engrenagem).
3. Implementar tela de **Login** (e-mail e senha via endpoint `/auth/v1/token` do Supabase) persistindo `access_token` e `refresh_token` no `chrome.storage.local`.
4. Implementar tela de **Captura**:
   - Ler `title` e `url` da aba ativa automaticamente (`chrome.tabs.query`).
   - Exibir chips de tags rápidas (ex: `Tech`, `Estudo`, `Lazer`, `Rapido`) + campo livre para digitar tag personalizada.
   - Campo opcional para nota curta.
   - Checkbox opcional: *"Fechar aba após salvar"*.
   - Botão **Salvar Vídeo** enviando `POST` autenticado para `/rest/v1/videos`.
5. Tratar renovação automática do token quando expirar (ou redirecionar para login se necessário).

### Criterio de Pronto

- Extensão carregada em *Modo Desenvolvedor* no Chrome/Edge.
- Login funciona e permanece salvo ao reabrir o navegador.
- Vídeo salvo aparece imediatamente na tabela `videos` do Supabase vinculado ao seu `user_id`.

---

## Sprint 3 - Plataforma Web (Tela de Casa)

**Objetivo:** Ter uma interface agradável para navegar, filtrar e assistir aos vídeos salvos em casa.

### Tarefas

1. Criar `web/index.html`, `web/styles.css` e `web/app.js`.
2. Conectar `@supabase/supabase-js` via CDN e configurar tela de **Login** + botão **Sair**.
3. Implementar listagem em cards:
   - Extrair automaticamente o ID de links do YouTube (`watch?v=`, `youtu.be/`, `shorts/`) para exibir a thumbnail.
   - Exibir fallback visual bonito para links de outros sites (Vimeo, cursos, etc.).
   - Mostrar título, tag, nota (se houver) e data em que foi salvo.
4. Implementar filtros e busca:
   - Abas de status: **Para assistir**, **Assistidos**, **Todos**.
   - Filtro por **Tag** (dinâmico, baseado nas tags salvas).
   - Barra de busca por título ou nota.
5. Implementar ações nos cards:
   - **Assistir:** abre player do YouTube embutido em um modal (ou abre em nova aba para outros sites).
   - **Marcar como assistido / voltar para pendente.**
   - **Excluir vídeo.**
6. Adicionar botão **+ Adicionar manualmente** (útil quando quiser salvar um link pelo celular sem usar a extensão).

### Criterio de Pronto

- Login e sessão funcionando no navegador.
- Vídeos salvos pela extensão aparecem com thumbnail e filtros funcionando.
- É possível assistir, marcar como visto e excluir sem erros.

---

## Sprint 4 - Deploy, Instalacao e Validacao Final

**Objetivo:** Colocar o projeto no ar para uso real entre trabalho e casa.

### Tarefas

1. Subir o repositório no GitHub.
2. Publicar a pasta `web/` gratuitamente no **GitHub Pages** (ou Vercel/Netlify) para acessar de qualquer dispositivo em casa (PC, notebook, celular).
3. Carregar a pasta `extension/` no navegador do trabalho via `chrome://extensions` (ou `edge://extensions`).
4. Escrever `README.md` com o passo a passo de configuração.
5. Fazer teste ponta a ponta: salvar um vídeo no trabalho -> abrir a URL publicada em casa -> assistir e marcar como assistido.

### Criterio de Pronto

- Fluxo completo funcionando entre dois dispositivos diferentes.

---

## Backlog Futuro (Pos-MVP)

Ideias para evoluir depois que o MVP estiver rodando no dia a dia:

- Atalho de teclado na extensão (ex: `Ctrl + Shift + S`) para salvar ainda mais rápido.
- Migrar o frontend web para **React** caso queira dashboards, playlists ou múltiplas telas.
- Contador de vídeos pendentes no badge do ícone da extensão.
- Filtro por duração ou prioridade (*Ver hoje*, *Fim de semana*).
