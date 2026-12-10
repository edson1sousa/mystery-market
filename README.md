# Mystery Market — versão 1.3

Jogo multiplayer de mercado fictício. Um computador cria e administra a sala; até quatro participantes entram pelo navegador do celular usando código ou QR Code.

## Partida

- Duração: **5 minutos**.
- 10 rodadas de 30 segundos.
- Encerramento automático e classificação por patrimônio ao final da décima rodada.
- Painel do administrador no computador e terminal individual nos celulares.

## Estrutura

- `client/`: interface React + Vite.
- `server/`: API Node.js/Express e comunicação em tempo real com Socket.IO.
- `render.yaml`: configuração de publicação do backend no Render.
- `client/vercel.json`: configuração de publicação do frontend na Vercel.

## Requisitos para Linux

- Ubuntu, Debian ou distribuição equivalente.
- Node.js 20 ou superior e npm.
- MySQL 8+ é opcional para persistir as salas após reiniciar o servidor.

Confira as versões:

```bash
node --version
npm --version
```

Se o comando `node` não existir ou mostrar versão anterior à 20, instale uma versão LTS atual do Node.js pelo método recomendado para sua distribuição (ou pelo NodeSource/nvm) e abra um terminal novo.

## Executar localmente no Linux

1. Extraia o ZIP e entre na pasta do projeto:

```bash
unzip mystery-market-v1.3-linux-github.zip
cd mystery-market
```

2. Instale as dependências do projeto, do servidor e do cliente:

```bash
npm run install:all
```

3. Em um terminal, inicie o servidor:

```bash
npm run dev --prefix server
```

4. Em outro terminal, na mesma pasta do projeto, inicie a interface:

```bash
npm run dev --prefix client
```

5. Abra no navegador: <http://localhost:5173>.

Para encerrar cada processo, pressione `Ctrl+C` no terminal correspondente.

### Jogar com celulares na mesma rede Wi-Fi

1. No computador Linux, descubra o IP local:

```bash
hostname -I
```

2. Crie o arquivo de configuração local do frontend:

```bash
cp client/.env.example client/.env.local
nano client/.env.local
```

Altere a linha para usar o IP do computador, por exemplo:

```env
VITE_SERVER_URL=http://192.168.1.50:3001
```

3. Reinicie o servidor Vite se ele já estiver aberto. No celular, conectado à mesma rede Wi-Fi, acesse `http://192.168.1.50:5173` (substitua pelo IP real).

4. Se o firewall UFW estiver ativo, permita as portas de desenvolvimento na rede local:

```bash
sudo ufw allow 5173/tcp
sudo ufw allow 3001/tcp
sudo ufw status
```

Não use essas regras de firewall para expor diretamente o computador à internet. Para acesso pela internet, publique o frontend e o backend conforme a seção seguinte.

## Publicar usando GitHub + Vercel + Render

O GitHub guarda o código-fonte; ele não mantém o servidor Node.js/Socket.IO em execução. Para o jogo multiplayer, publique o frontend e o backend separadamente.

### 1. Enviar o projeto ao GitHub

Crie um repositório no GitHub. No terminal Linux, dentro da pasta `mystery-market`, execute (substitua a URL pela URL do seu repositório):

```bash
git init
git add .
git commit -m "Publica Mystery Market 1.3"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/mystery-market.git
git push -u origin main
```

Não envie arquivos `.env` nem senhas. Eles já estão ignorados pelo `.gitignore`; envie apenas os arquivos `.env.example`.

### 2. Publicar o backend no Render

1. Entre em <https://render.com> e conecte sua conta GitHub.
2. Escolha **New + → Blueprint** e selecione o repositório `mystery-market`.
3. O Render localizará `render.yaml` e criará o serviço `mystery-market-api`.
4. Nas variáveis de ambiente do serviço, preencha `CLIENT_ORIGIN` com a origem do frontend depois de publicá-lo na Vercel, por exemplo `https://mystery-market.vercel.app` (sem barra no final).
5. `MYSQL_URL` é opcional. Para persistência entre reinicializações, configure uma instância MySQL e coloque a URL de conexão nessa variável. Sem ela, o jogo funciona em memória, mas as salas se perdem quando o processo reinicia.
6. Aguarde o deploy terminar e teste `https://SEU-SERVICO.onrender.com/health`. A resposta esperada contém `"ok":true`.

Copie a URL base do backend, por exemplo `https://mystery-market-api.onrender.com`.

### 3. Publicar o frontend na Vercel

1. Entre em <https://vercel.com> e conecte sua conta GitHub.
2. Escolha **Add New → Project** e importe o repositório.
3. Em **Root Directory**, selecione `client`.
4. A Vercel deve detectar Vite. Os arquivos `client/vercel.json` já definem o comando de build e a pasta `dist`.
5. Antes de publicar, adicione a variável de ambiente:

```env
VITE_SERVER_URL=https://SEU-SERVICO.onrender.com
```

Use a URL real do backend, sem barra no final. Faça o deploy e copie o domínio publicado do frontend.

### 4. Ligar o frontend ao backend

Volte às configurações do serviço no Render e defina `CLIENT_ORIGIN` com o domínio exato da Vercel, por exemplo:

```env
CLIENT_ORIGIN=https://mystery-market.vercel.app
```

Se usar mais de um domínio, separe as origens por vírgula. Salve e faça novo deploy/restart do backend. Se alterar `VITE_SERVER_URL` na Vercel, faça um novo deploy do frontend para incorporar a variável.

Abra o endereço da Vercel, crie uma sala no computador e entre com os celulares. Todos os dispositivos precisam acessar o mesmo domínio publicado.

## MySQL opcional no Linux

Crie o banco de dados:

```sql
CREATE DATABASE mystery_market CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Copie o exemplo e edite as credenciais:

```bash
cp server/.env.example server/.env
nano server/.env
```

Configure `MYSQL_URL` no formato `mysql://usuario:senha@host:3306/mystery_market` e reinicie o servidor. A tabela `game_rooms` é criada automaticamente.

## Solução de problemas

- **A página abre, mas não conecta:** confira `VITE_SERVER_URL`, `CLIENT_ORIGIN` e se o backend responde em `/health`.
- **No celular não abre:** confirme que computador e celular estão na mesma Wi-Fi, use o IP local correto e verifique o firewall.
- **Erro de versão do Node:** use Node.js 20 ou superior.
- **Primeiro acesso ao backend no Render demora:** em planos gratuitos, o serviço pode ficar inativo quando não é usado e levar algum tempo para iniciar novamente. Faça o teste de saúde antes da partida.
- **Salas somem depois de reiniciar:** configure `MYSQL_URL`; sem banco, o armazenamento é somente em memória.

## Observações de segurança

Esta é uma versão MVP: não possui autenticação por senha nem criptografia dos tokens de reconexão no cliente. Use HTTPS em hospedagem pública, não compartilhe tokens e não publique credenciais no GitHub. O QR Code utiliza um serviço externo para gerar a imagem.
