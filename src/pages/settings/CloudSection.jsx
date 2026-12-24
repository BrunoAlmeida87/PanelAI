// Configurações → Sincronização na nuvem (Firebase).
// O módulo do Firebase é carregado só quando necessário.
// Com a casa aberta, o Básico mostra só a casa, a conta e "Sair"; pessoas, contas de tela e o assistente
// ficam no Avançado (`advanced`). A tela de entrar (`gate`) e os passos de login mostram tudo.

import { useEffect, useState } from 'preact/hooks';
import { Bot, Cloud, CloudOff, FlaskConical, LogIn, LogOut, Mail, MonitorSmartphone, RefreshCw, Trash2, UserPlus, Users } from 'lucide-preact';
import { exitDemo, useStore } from '../../storage/store.js';
import { toast, confirmDialog } from '../../components/ui.jsx';

const api = () => import('../../cloud/session.js');

const AUTH_ERRORS = {
  'auth/popup-closed-by-user': 'Login cancelado.',
  'auth/cancelled-popup-request': 'Login cancelado.',
  'auth/popup-blocked': 'O navegador bloqueou a janela de login. Permita pop-ups para este site ou entre com e-mail e senha.',
  'auth/unauthorized-domain': 'Este endereço não está autorizado no Firebase (Authentication → Configurações → Domínios autorizados).',
  'auth/operation-not-allowed': 'Esse tipo de login não está ativado no Firebase (Authentication → Método de login).',
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/email-already-in-use': 'Já existe uma conta com esse e-mail. Use "Entrar".',
  'auth/weak-password': 'Senha fraca: use pelo menos 6 caracteres.',
  'auth/invalid-email': 'E-mail inválido.',
  'auth/missing-password': 'Digite a senha.',
  'auth/network-request-failed': 'Sem conexão com a internet.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
  'permission-denied': 'Sem permissão no Firestore. Confira se as regras (firestore.rules) foram publicadas.',
  unavailable: 'Sem conexão com a nuvem. Tente de novo com internet.',
};

const errorText = (err) => AUTH_ERRORS[err?.code] ?? err?.message ?? String(err);

export function CloudSection({ gate = false, advanced = true }) {
  const s = useStore();
  const c = s.cloud;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // undefined = não procurado ainda; null = nenhuma casa; objeto = casa encontrada
  const [found, setFound] = useState(undefined);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      return await fn(await api());
    } catch (err) {
      console.error(err);
      setError(errorText(err));
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  const afterLogin = (r) => {
    if (r) setFound(r.household ?? null);
  };

  // Sem a nuvem ativa, o Firebase só é carregado agora (ao abrir esta tela): de propósito, uma vez só.
  useEffect(() => {
    if (c.configured && s.mode !== 'cloud' && s.mode !== 'demo') {
      api()
        .then((a) => a.initCloudUi())
        .catch((err) => setError(errorText(err)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Usuário já logado, sem casa aberta: procura a casa ao abrir a tela.
  useEffect(() => {
    if (s.mode !== 'cloud' && s.mode !== 'demo' && c.user?.verified && found === undefined) {
      run((a) => a.findMyHousehold()).then((h) => setFound(h ?? null));
    }
  }, [s.mode, c.user?.email, c.user?.verified, found]);

  return (
    <section class={`card card-pad form-section ${gate ? 'gate-card' : ''}`} style={gate ? undefined : 'margin-top:16px'} aria-labelledby="nuvem">
      <h2 id="nuvem" class="section-title" style="margin:0;display:flex;gap:8px;align-items:center">
        {gate ? (
          'Entrar no PanelAI'
        ) : (
          <>
            <Cloud size={18} /> Sincronização na nuvem
          </>
        )}
      </h2>
      <Body s={s} c={c} busy={busy} run={run} found={found} setFound={setFound} afterLogin={afterLogin} gate={gate} advanced={advanced} />
      {(error || c.error) && (
        <div class="notice" role="alert" style="background:var(--danger-light);color:var(--danger)">
          {error || c.error}
        </div>
      )}
    </section>
  );
}

function Body({ s, c, busy, run, found, setFound, afterLogin, gate, advanced }) {
  if (!c.configured) {
    return (
      <div class="notice info">
        <CloudOff size={18} />
        <span>
          A nuvem ainda não está configurada, então os dados ficam só neste aparelho. Para compartilhar com outras pessoas da casa, configure o Firebase
          (passo a passo em <code>docs/FIREBASE.md</code> no projeto).
        </span>
      </div>
    );
  }
  if (s.mode === 'demo') {
    return (
      <>
        <div class="notice info">
          <FlaskConical size={18} />
          <span>
            Você está no <strong>modo de teste</strong>, com dados de exemplo. Nada é enviado para a nuvem: as alterações ficam só neste navegador.
          </span>
        </div>
        <div class="toolbar">
          <button type="button" class="btn btn-primary" onClick={exitDemo}>
            <LogIn size={16} /> Sair do teste e entrar na conta
          </button>
        </div>
      </>
    );
  }
  if (c.status === 'checking') return <p class="small muted">Verificando a conta…</p>;
  if (s.mode === 'cloud') return <ActiveHousehold s={s} c={c} busy={busy} run={run} advanced={advanced} />;
  if (!c.user) return <SignIn busy={busy} run={run} afterLogin={afterLogin} gate={gate} />;
  if (!c.user.verified) {
    return (
      <>
        <div class="notice info">
          <Mail size={18} />
          <span>
            Enviamos um e-mail de confirmação para <strong>{c.user.email}</strong>. Abra o link do e-mail (veja também o spam) e depois toque em "Já confirmei".
          </span>
        </div>
        <div class="toolbar">
          <button type="button" class="btn btn-primary" disabled={busy} onClick={() => run((a) => a.checkVerification()).then(afterLogin)}>
            <RefreshCw size={16} /> Já confirmei
          </button>
          <button
            type="button"
            class="btn btn-secondary"
            disabled={busy}
            onClick={() => run((a) => a.resendVerification()).then(() => toast('E-mail reenviado'))}
          >
            Reenviar e-mail
          </button>
          <SignOutButton busy={busy} run={run} />
        </div>
      </>
    );
  }
  return <NoHouseholdYet c={c} busy={busy} run={run} found={found} setFound={setFound} gate={gate} />;
}

function SignIn({ busy, run, afterLogin, gate }) {
  const [withEmail, setWithEmail] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const submit = (kind) => (e) => {
    e?.preventDefault?.();
    run((a) => (kind === 'new' ? a.signUpEmail(email, password) : a.signInEmail(email, password))).then(afterLogin);
  };

  return (
    <>
      <p class="small muted" style="margin:0">
        {gate
          ? 'Só as pessoas da casa podem ver e alterar os dados. Entre com o e-mail que foi cadastrado na casa.'
          : 'Entre com a sua conta para compartilhar cardápio, lista de compras e estoque com as pessoas da casa. Cada pessoa entra com o próprio e-mail e todos veem as mesmas informações, atualizadas na hora.'}
      </p>
      <div class="toolbar">
        <button type="button" class="btn btn-primary" disabled={busy} onClick={() => run((a) => a.signInGoogle()).then(afterLogin)}>
          <LogIn size={16} /> Entrar com Google
        </button>
        <button type="button" class="btn btn-secondary" disabled={busy} onClick={() => setWithEmail((v) => !v)} aria-expanded={withEmail}>
          <Mail size={16} /> Entrar com e-mail e senha
        </button>
      </div>
      {withEmail && (
        <form class="form-section" style="gap:10px" onSubmit={submit('login')}>
          <label class="field">
            <span class="label">E-mail</span>
            <input class="input" type="email" autoComplete="email" required value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
          </label>
          <label class="field">
            <span class="label">Senha</span>
            <input
              class="input"
              type="password"
              autoComplete="current-password"
              minLength={6}
              required
              value={password}
              onInput={(e) => setPassword(e.currentTarget.value)}
            />
            <span class="hint">Mínimo de 6 caracteres. Ao criar a conta, enviamos um e-mail de confirmação.</span>
          </label>
          <div class="toolbar">
            <button type="submit" class="btn btn-primary" disabled={busy}>
              Entrar
            </button>
            <button type="button" class="btn btn-secondary" disabled={busy || !email || password.length < 6} onClick={submit('new')}>
              Criar conta
            </button>
            <button
              type="button"
              class="btn btn-ghost"
              disabled={busy || !email}
              onClick={() => run((a) => a.resetPassword(email)).then(() => toast('Se a conta existir, enviamos um e-mail para trocar a senha'))}
            >
              Esqueci a senha
            </button>
          </div>
        </form>
      )}
    </>
  );
}

function NoHouseholdYet({ c, busy, run, found, setFound, gate }) {
  const [name, setName] = useState('Nossa casa');

  if (found === undefined) return <p class="small muted">Procurando sua casa na nuvem…</p>;

  if (found) {
    return (
      <>
        {found.role === 'viewer' ? (
          <>
            <p style="margin:0">
              Esta é uma <strong>conta de tela</strong> da casa <strong>{found.name}</strong>.
            </p>
            <p class="small muted" style="margin:0">
              Ela só lê os dados, para mostrar o display (não altera nada).
            </p>
          </>
        ) : (
          <>
            <p style="margin:0">
              Você faz parte da casa <strong>{found.name}</strong>.
            </p>
            <p class="small muted" style="margin:0">
              Ao entrar, este aparelho passa a mostrar os dados da casa, atualizados na hora.
            </p>
          </>
        )}
        <div class="toolbar">
          <button type="button" class="btn btn-primary" disabled={busy} onClick={() => run((a) => a.joinHousehold(found))}>
            <Cloud size={16} /> Entrar na casa
          </button>
          <SignOutButton busy={busy} run={run} />
        </div>
      </>
    );
  }

  const create = async () => {
    const ok = await confirmDialog({
      title: 'Criar casa na nuvem',
      message:
        'As receitas, cardápios, despensa e histórico deste aparelho serão enviados para a nuvem e passarão a ser compartilhados com as pessoas que você adicionar.',
      confirmLabel: 'Criar e enviar',
    });
    if (ok) run((a) => a.createHouseholdFromThisDevice(name));
  };

  const retry = () => run((a) => a.findMyHousehold()).then((h) => setFound(h ?? null));

  if (gate) {
    return (
      <>
        <div class="notice" style="background:var(--amber-light);color:var(--amber)">
          <Users size={18} />
          <span>
            O e-mail <strong>{c.user.email}</strong> ainda não tem acesso. Peça para o responsável pela casa adicioná-lo em{' '}
            <strong>Configurações → Avançado → Pessoas da casa</strong>{' '}
            e depois toque em "Procurar de novo".
          </span>
        </div>
        <div class="toolbar">
          <button type="button" class="btn btn-primary" disabled={busy} onClick={retry}>
            <RefreshCw size={16} /> Procurar de novo
          </button>
          <SignOutButton busy={busy} run={run} label="Entrar com outra conta" />
        </div>
        <details class="small">
          <summary class="muted" style="cursor:pointer;min-height:32px">Primeira configuração: criar uma casa nova</summary>
          <p class="muted">
            Só funciona se a criação de casas estiver liberada nas regras do Firebase (veja docs/FIREBASE.md). A casa começa com os dados que este navegador já
            tinha guardado ou, se não houver, com as receitas de exemplo.
          </p>
          <div class="toolbar">
            <input class="input" style="flex:1;min-width:160px" value={name} maxLength={60} aria-label="Nome da casa" onInput={(e) => setName(e.currentTarget.value)} />
            <button type="button" class="btn btn-secondary" disabled={busy || !name.trim()} onClick={() => run((a) => a.createHouseholdFromThisDevice(name))}>
              <Cloud size={16} /> Criar casa
            </button>
          </div>
        </details>
      </>
    );
  }

  return (
    <>
      <p class="small muted" style="margin:0">
        Conectado como <strong>{c.user.email}</strong>. Ainda não há uma casa com este e-mail.
      </p>
      <div class="notice info">
        <Users size={18} />
        <span>
          <strong>É a primeira pessoa?</strong> Crie a casa com os dados deste aparelho e depois adicione o e-mail das outras pessoas.
          <br />
          <strong>Alguém já criou?</strong> Peça para adicionarem <strong>{c.user.email}</strong> em Configurações e toque em "Procurar de novo".
        </span>
      </div>
      <label class="field">
        <span class="label">Nome da casa</span>
        <input class="input" value={name} maxLength={60} onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      <div class="toolbar">
        <button type="button" class="btn btn-primary" disabled={busy || !name.trim()} onClick={create}>
          <Cloud size={16} /> Criar casa com os dados deste aparelho
        </button>
        <button type="button" class="btn btn-secondary" disabled={busy} onClick={retry}>
          <RefreshCw size={16} /> Procurar de novo
        </button>
        <SignOutButton busy={busy} run={run} />
      </div>
    </>
  );
}

function ActiveHousehold({ s, c, busy, run, advanced }) {
  const [email, setEmail] = useState('');
  const h = c.household;
  const isOwner = h && c.user && h.ownerEmail === c.user.email;

  const add = (e) => {
    e.preventDefault();
    run(async (a) => {
      await a.addMember(email);
      toast(`${email} adicionado(a). Peça para entrar no PanelAI com esse e-mail.`);
      setEmail('');
    });
  };

  const remove = async (m) => {
    const ok = await confirmDialog({
      title: 'Remover pessoa',
      message: `${m} deixará de ver e alterar os dados da casa.`,
      confirmLabel: 'Remover',
      danger: true,
    });
    if (ok) run((a) => a.removeMember(m));
  };

  return (
    <>
      <div class="notice info">
        <Cloud size={18} />
        <span>
          Dados compartilhados na casa <strong>{h?.name ?? '…'}</strong>. As alterações aparecem na hora para todos. Sem internet, tudo continua funcionando e é enviado
          quando a conexão voltar{c.pending > 0 ? ' (há alterações aguardando envio)' : ''}.
        </span>
      </div>
      <p class="small muted" style="margin:0">
        Conectado como <strong>{c.user?.email}</strong>
        {isOwner ? ' · responsável pela casa' : ''}
      </p>
      {advanced && h && (
        <div class="field">
          <span class="label">Pessoas da casa</span>
          <ul style="list-style:none;margin:0;padding:0;display:grid;gap:6px">
            {h.memberEmails.map((m) => (
              <li key={m} style="display:flex;gap:8px;align-items:center;justify-content:space-between">
                <span>
                  {m}
                  {m === h.ownerEmail && <span class="badge badge-green" style="margin-left:6px">responsável</span>}
                </span>
                {isOwner && m !== h.ownerEmail && (
                  <button type="button" class="btn btn-danger-ghost" disabled={busy} onClick={() => remove(m)} aria-label={`Remover ${m}`}>
                    <Trash2 size={16} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {advanced && h && (isOwner || h.viewerEmails?.length > 0) && <ViewerAccounts h={h} isOwner={isOwner} busy={busy} run={run} />}
      {advanced && h && (isOwner || h.agentEmails?.length > 0) && <AgentAccounts h={h} isOwner={isOwner} busy={busy} run={run} />}
      {advanced && isOwner && (
        <form class="field" onSubmit={add}>
          <span class="label">Convidar pessoa</span>
          <div class="input-group" style="display:flex;gap:8px;flex-wrap:wrap">
            <input
              class="input"
              style="flex:1;min-width:200px"
              type="email"
              required
              placeholder="email@exemplo.com"
              value={email}
              onInput={(e) => setEmail(e.currentTarget.value)}
              aria-label="E-mail da pessoa"
            />
            <button type="submit" class="btn btn-secondary" disabled={busy || !email}>
              <UserPlus size={16} /> Adicionar
            </button>
          </div>
          <span class="hint">A pessoa abre o PanelAI, vai em Configurações e entra com esse mesmo e-mail (Google ou e-mail e senha).</span>
        </form>
      )}
      <div class="toolbar">
        {advanced && h && !isOwner && <LeaveButton busy={busy} run={run} name={h.name} />}
        <SignOutButton busy={busy} run={run} label="Sair da conta neste aparelho" />
      </div>
    </>
  );
}

/**
 * Contas de tela (só leitura): a conta que o GitHub usa para gerar a imagem do
 * display (docs/DISPLAY.md). Leem os dados da casa, mas não gravam nada.
 */
function ViewerAccounts({ h, isOwner, busy, run }) {
  const [email, setEmail] = useState('');
  const viewers = h.viewerEmails ?? [];

  const add = (e) => {
    e.preventDefault();
    run(async (a) => {
      await a.addViewer(email);
      toast(`${email} cadastrada como conta de tela (só leitura).`);
      setEmail('');
    });
  };

  const remove = async (m) => {
    const ok = await confirmDialog({
      title: 'Remover conta de tela',
      message: `${m} deixará de ler os dados da casa. A imagem do display para de ser atualizada até outra conta de tela ser cadastrada.`,
      confirmLabel: 'Remover',
      danger: true,
    });
    if (ok) run((a) => a.removeViewer(m));
  };

  return (
    <div class="field">
      <span class="label with-icon">
        <MonitorSmartphone size={14} /> Contas de tela (só leitura)
      </span>
      {viewers.length > 0 ? (
        <ul style="list-style:none;margin:0;padding:0;display:grid;gap:6px">
          {viewers.map((m) => (
            <li key={m} style="display:flex;gap:8px;align-items:center;justify-content:space-between">
              <span>{m}</span>
              {isOwner && (
                <button type="button" class="btn btn-danger-ghost" disabled={busy} onClick={() => remove(m)} aria-label={`Remover a conta de tela ${m}`}>
                  <Trash2 size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p class="small muted" style="margin:0">Nenhuma conta de tela.</p>
      )}
      {isOwner && (
        <form style="display:flex;gap:8px;flex-wrap:wrap" onSubmit={add}>
          <input
            class="input"
            style="flex:1;min-width:200px"
            type="email"
            required
            placeholder="tela@exemplo.com"
            value={email}
            onInput={(e) => setEmail(e.currentTarget.value)}
            aria-label="E-mail da conta de tela"
          />
          <button type="submit" class="btn btn-secondary" disabled={busy || !email}>
            <MonitorSmartphone size={16} /> Adicionar tela
          </button>
        </form>
      )}
      <span class="hint">
        Use um e-mail só para a tela. Ela lê os dados da casa para gerar a imagem do display, mas não consegue alterar nem apagar nada. Passo a passo
        em <code>docs/DISPLAY.md</code>.
      </span>
    </div>
  );
}

/**
 * Assistente (ex.: Claude): lança cardápio, tarefas, compras, estoque, recados e
 * compromissos e pede a atualização da tela, com uma conta só dele. Não vê nem muda
 * o resto da casa (firestore.rules, docs/ASSISTENTE.md).
 */
function AgentAccounts({ h, isOwner, busy, run }) {
  const [email, setEmail] = useState('');
  const agents = h.agentEmails ?? [];

  const add = (e) => {
    e.preventDefault();
    run(async (a) => {
      await a.addAgent(email);
      toast(`${email} cadastrado como assistente.`);
      setEmail('');
    });
  };

  const remove = async (m) => {
    const ok = await confirmDialog({
      title: 'Remover assistente',
      message: `${m} deixará de ler e lançar dados na casa na hora.`,
      confirmLabel: 'Remover',
      danger: true,
    });
    if (ok) run((a) => a.removeAgent(m));
  };

  return (
    <div class="field">
      <span class="label with-icon">
        <Bot size={14} /> Assistente (Claude)
      </span>
      {agents.length > 0 ? (
        <ul style="list-style:none;margin:0;padding:0;display:grid;gap:6px">
          {agents.map((m) => (
            <li key={m} style="display:flex;gap:8px;align-items:center;justify-content:space-between">
              <span>{m}</span>
              {isOwner && (
                <button type="button" class="btn btn-danger-ghost" disabled={busy} onClick={() => remove(m)} aria-label={`Remover o assistente ${m}`}>
                  <Trash2 size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p class="small muted" style="margin:0">Nenhum assistente.</p>
      )}
      {isOwner && (
        <form style="display:flex;gap:8px;flex-wrap:wrap" onSubmit={add}>
          <input
            class="input"
            style="flex:1;min-width:200px"
            type="email"
            required
            placeholder="assistente@exemplo.com"
            value={email}
            onInput={(e) => setEmail(e.currentTarget.value)}
            aria-label="E-mail do assistente"
          />
          <button type="submit" class="btn btn-secondary" disabled={busy || !email}>
            <Bot size={16} /> Adicionar assistente
          </button>
        </form>
      )}
      <span class="hint">
        Use um e-mail só para o assistente. Ele lança cardápio, tarefas, compras, estoque, recados e compromissos e pede a atualização da tela, mas não vê
        fotos nem Montessori e não muda configurações, layouts nem as pessoas da casa. Passo a passo em <code>docs/ASSISTENTE.md</code>.
      </span>
    </div>
  );
}

function LeaveButton({ busy, run, name }) {
  const onClick = async () => {
    const ok = await confirmDialog({
      title: 'Sair da casa',
      message: `Você deixa de ver e alterar os dados da casa ${name} e este aparelho volta para a tela de entrar. Para voltar, o responsável precisa adicionar seu e-mail de novo.`,
      confirmLabel: 'Sair da casa',
      danger: true,
    });
    if (ok) run((a) => a.leaveHousehold());
  };
  return (
    <button type="button" class="btn btn-danger-ghost" disabled={busy} onClick={onClick}>
      <LogOut size={16} /> Sair da casa
    </button>
  );
}

function SignOutButton({ busy, run, label = 'Sair' }) {
  const s = useStore();
  const onClick = async () => {
    if (s.mode === 'cloud') {
      const ok = await confirmDialog({
        title: 'Sair da conta',
        message:
          s.cloud.pending > 0
            ? 'Há alterações que ainda não foram enviadas para a nuvem e serão perdidas. Conecte-se à internet antes de sair, se puder.'
            : 'Este aparelho deixa de mostrar os dados da casa e volta para a tela de entrar. Os dados continuam salvos na nuvem para as outras pessoas.',
        confirmLabel: 'Sair',
        danger: s.cloud.pending > 0,
      });
      if (!ok) return;
    }
    run((a) => a.signOutCloud());
  };
  return (
    <button type="button" class="btn btn-ghost" disabled={busy} onClick={onClick}>
      <LogOut size={16} /> {label}
    </button>
  );
}
