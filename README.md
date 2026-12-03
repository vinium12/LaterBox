# LaterBox

Ferramenta pessoal para acabar com o acúmulo de abas abertas no navegador. Com um clique na extensão, você envia o vídeo para a nuvem e fecha a aba; em casa (no PC ou celular), acessa uma plataforma web limpa para assistir com calma.

## Estrutura do Projeto

```text
LaterBox/
├── .github/workflows/pages.yml  # Deploy automatico da pasta web/ no GitHub Pages
├── extension/                   # Extensao Chrome/Edge (Manifest V3)
│   ├── manifest.json
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── sql/
│   └── schema.sql               # Tabela videos, indices e politicas RLS
├── web/                         # Plataforma web (HTML/CSS/JS puro + Supabase CDN)
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── PLANO_SPRINTS.md
└── README.md
```

---

## 1. Configurar o Banco de Dados (Supabase)

1. Crie um projeto gratuito no [Supabase](https://supabase.com/).
2. No menu esquerdo, abra **SQL Editor > + New query**, cole o conteúdo de [`sql/schema.sql`](sql/schema.sql) e clique em **Run**.
3. Vá em **Authentication > Users > Add user > Create new user** e crie o seu usuário pessoal (marque *Auto Confirm User*).
4. Em **Authentication > Sign In / Providers** (ou *Auth Settings*), desative **Allow new users to sign up** (`OFF`) para impedir cadastros públicos.
5. Em **Project Settings > Data API** (ou **API**), copie:
   - **Project URL** (formato `https://seuprojeto.supabase.co`)
   - **Anon Public Key**

---

## 2. Instalar a Extensão (Chrome ou Edge)

1. Abra `chrome://extensions` (no Chrome) ou `edge://extensions` (no Edge).
2. Ative o **Modo do desenvolvedor** (*Developer mode*).
3. Clique em **Carregar sem compactação** (*Load unpacked*) e selecione a pasta `extension/`.
4. Fixe o ícone do **LaterBox** na barra do navegador.
5. No primeiro acesso, informe a **Project URL** e a **Anon Public Key** e faça login com o usuário criado no Supabase.

---

## 3. Publicar a Plataforma Web (GitHub Pages)

O repositório já inclui o workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) configurado para publicar automaticamente a pasta `web/`.

1. Envie os commits para a branch `main` no GitHub (`git push origin main`).
2. No repositório do GitHub, acesse **Settings > Pages**.
3. Em **Build and deployment > Source**, selecione **GitHub Actions**.
4. Após o workflow finalizar em **Actions**, a plataforma estará disponível em:
   `https://<seu-usuario>.github.io/LaterBox/`
5. Ao abrir pela primeira vez em casa (ou no celular), informe a **Project URL** e a **Anon Public Key** (salvas apenas no `localStorage` do dispositivo) e faça login.

---

## 4. Uso no Dia a Dia

- **Capturar:** na aba do vídeo, clique no ícone do LaterBox, escolha uma tag rápida (ou digite uma personalizada), adicione uma nota opcional, marque *"Fechar aba após salvar"* se quiser e clique em **Salvar Vídeo**.
- **Assistir:** acesse a plataforma web, filtre por status (**Para assistir**, **Assistidos**, **Todos**), por **Tag** ou pela busca. Links do YouTube abrem direto no player embutido; outros sites abrem em nova aba.
- **Adicionar pelo celular:** use o botão **+ Adicionar** no topo da plataforma web.
