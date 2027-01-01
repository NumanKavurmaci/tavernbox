import { createWriteStream, existsSync, mkdirSync, rmSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createShortcut, open } from './desktop.mjs';
import { EnvFile } from './env-file.mjs';
import { GameServer } from './game-server.mjs';
import { GameMaster } from './gm.mjs';
import { DEFAULT, OFFERED, chosenLanguage } from './language.mjs';
import { Funnel } from './funnel.mjs';
import { Problem } from './problem.mjs';
import { Project } from './project.mjs';
import { writeReport } from './report.mjs';
import { Saves, isCloud } from './saves.mjs';
import { Site } from './site.mjs';
import { Tunnel } from './tunnel.mjs';
import { Updates, gameVersion, issuePage, releasePage } from './updates.mjs';

const LOOK_WHILE_EMPTY_MS = 3000;
const LOOK_MS = 15_000;

/** What the page sent, as texts: nothing keeps it from sending something else. */
const textsOf = (input) => Object.fromEntries(Object.entries(input).map(([name, value]) => [name, String(value)]));

/** An invitation to a table; the code is left out where having the link is enough. */
export function inviteLink(base, { slug, signupCode }, needsCode) {
  const url = new URL(`/games/${slug}`, base);
  if (needsCode) url.searchParams.set('signup-code', signupCode);
  return url.toString();
}

/**
 * Everything the panel can do, one thing at a time. The page only shows
 * `state()` and calls `actions` by name.
 */
export class Host {
  constructor(root, { tunnel, funnel } = {}) {
    this.project = new Project(root);
    this.env = new EnvFile(this.project.path('.env'));
    this.saves = new Saves(this.project, this.env);
    this.gm = new GameMaster(this.project, this.env);
    this.site = new Site(this.project, this.env);
    this.updates = new Updates(this.project, this.env);
    this.server = new GameServer(this.project, (problem) => this.lost(problem), (trouble) => this.heardOfGm(trouble));
    const broken = () => {
      this.reachable = null;
      this.server.tell(null);
      this.fail(new Problem('Davet bağlantısı koptu', 'Yeniden “Davet et”e bas. Sabit site adresin yoksa arkadaşlarına yeni linki gönder.'));
    };
    /** The ways out: a new address from Cloudflare each time, or the lasting one of the host's Tailscale account. */
    this.quick = new Tunnel(this.project, broken, tunnel);
    this.lasting = new Funnel(this.project, broken, {
      onConsent: (url) => {
        this.step('Açılan sayfada Funnel’a izin ver');
        open(url);
      },
      ...funnel,
    });
    this.tunnel = this.usesTailscale() ? this.lasting : this.quick;
    /** What is being done now, in words; null when idle. */
    this.task = null;
    this.problem = null;
    /** What was shown before the action that runs now. */
    this.reported = null;
    /** The last problem that was about a turn of the Game Master. */
    this.gmProblem = null;
    /** Who and what is in the saved games, as last seen. */
    this.info = null;
    /** Whether the link was seen to work from the outside; null until that is known. */
    this.reachable = null;
    /** Whether Cloudflare takes unusually long to make the link's name. */
    this.slow = false;
    this.published = '';
    this.lookedAt = 0;
    this.looking = false;
  }

  get port() {
    return Number(this.env.values().PORT || 8787);
  }

  usesTailscale() {
    return this.env.values().INVITE_WAY === 'tailscale';
  }

  state() {
    const target = this.saves.target();
    const base = this.tunnel.url ? (this.site.url() ?? this.tunnel.url) : null;
    return {
      language: { chosen: chosenLanguage(this.env), offered: OFFERED },
      task: this.task,
      problem: this.problem?.toJSON() ?? null,
      /** A newer version that can be downloaded. */
      update: this.updates.newer,
      installed: this.project.isInstalled(),
      open: this.server.isRunning && this.task?.id !== 'open',
      hasOldGame: existsSync(this.project.path('data/game.db')),
      gm: this.gm.state(),
      players: this.info?.users ?? null,
      invite: {
        open: base !== null,
        reachable: this.reachable,
        slow: this.slow,
        fixed: this.site.url() !== undefined || this.usesTailscale(),
        tailscale: this.usesTailscale(),
        site: this.site.url() ?? '',
        own: this.site.isOwn(),
        tables: (this.info?.parties ?? []).map((party) => ({
          name: party.name,
          // Opened before it exists, the address stays unknown to that computer for up to half an hour.
          link: base && this.reachable !== null ? inviteLink(base, party, this.site.needsCode()) : null,
        })),
      },
      saves: {
        cloud: isCloud(target) ? new URL(target).hostname : null,
        backups: this.saves.list(),
      },
    };
  }

  fail(error) {
    this.problem = Problem.from(error);
    // The panel's own log: a report tells what the host was told.
    console.error(`${new Date().toISOString()} ${this.problem.title} ${JSON.stringify(this.problem.values)}\n${this.problem.detail}`);
  }

  /** Shows why the Game Master is silent, until it answers again. */
  heardOfGm(trouble) {
    if (trouble) {
      this.fail(this.gm.trouble(trouble));
      this.gmProblem = this.problem;
    } else if (this.gmProblem && this.problem === this.gmProblem) this.problem = null;
  }

  lost(problem) {
    this.tunnel.stop();
    this.fail(problem);
  }

  step(label) {
    this.task = { ...this.task, label };
  }

  /** Runs one action by its name. A second one has to wait, because they share the server and the saved games. */
  async act(id, input = {}) {
    const action = Object.hasOwn(this.actions, id) ? this.actions[id] : undefined;
    if (!action) throw new Problem('Bu işlem tanınmıyor');
    if (this.task) throw new Problem('Önceki işlem sürüyor', 'Bitince yeniden dene.');
    this.task = { id, label: 'Hazırlanıyor' };
    this.reported = this.problem;
    this.problem = null;
    try {
      return (await action(input)) ?? {};
    } catch (error) {
      this.fail(error);
      throw this.problem;
    } finally {
      this.task = null;
    }
  }

  /** Reads the saved games again, now and then: players register and rename tables in the game, not here. */
  async look(force = false) {
    if (this.looking || !this.project.isInstalled()) return;
    const wait = this.info?.users.length ? LOOK_MS : LOOK_WHILE_EMPTY_MS;
    if (!force && (this.task || Date.now() - this.lookedAt < wait)) return;
    this.looking = true;
    try {
      this.info = await this.saves.info();
      if (this.reachable) await this.publish();
    } catch (error) {
      if (force || error instanceof Problem) this.fail(error instanceof Problem ? error : new Problem('Kayıtlar okunamadı', 'Kayıtların bulutta duruyorsa internet bağlantını kontrol et.', error.message));
    } finally {
      this.lookedAt = Date.now();
      this.looking = false;
    }
  }

  /** Points every table's name on the shared site at this computer, when something changed. */
  async publish() {
    if (!this.site.url()) return;
    const slugs = this.info.parties.map((party) => party.slug);
    const now = [this.site.url(), this.tunnel.url, ...slugs].join(' ');
    if (now === this.published) return;
    this.published = now;
    for (const slug of slugs) await this.site.publish(slug, this.tunnel.url);
  }

  /** The link was seen to work, or not to. Only one that worked is handed on to the game and the shared site. */
  async reached(url, works) {
    this.reachable = works;
    if (!works) return;
    this.server.tell(url);
    await this.publish().catch((error) => this.fail(error));
  }

  async prepare() {
    if (!this.project.isInstalled()) {
      this.step('Parçalar kutudan çıkarılıyor. İlk seferde birkaç dakika sürebilir');
      await this.project.install();
    }
    if (!this.project.isBuilt()) {
      this.step('Masa kuruluyor');
      await this.project.build();
    }
    if (this.gm.signedIn === undefined) await this.gm.checkSignIn();
  }

  async open() {
    await this.prepare();
    if (this.server.isRunning) return;
    this.step('Kayıtların yedeği alınıyor');
    // A backup that fails must not keep friends from playing.
    let warning;
    await this.saves.backup('automatic').catch((error) => (warning = error));
    this.step('Masa açılıyor');
    await this.server.start(this.port);
    if (this.reachable) this.server.tell(this.tunnel.url);
    await this.look(true);
    if (warning) this.fail(warning);
  }

  /** Does something that needs the table closed, and opens it again if it was open. */
  async whileClosed(work) {
    const wasOpen = this.server.isRunning;
    if (wasOpen) this.step('Masa kısa süreliğine kapatılıyor');
    await this.server.stop();
    try {
      return await work();
    } finally {
      if (wasOpen) await this.open();
      else await this.look(true);
    }
  }

  /** Ends the game. The server stores everything as it stops; a backup of that is made too. */
  async close() {
    const wasOpen = this.server.isRunning;
    this.tunnel.stop();
    this.reachable = null;
    await this.server.stop();
    if (wasOpen) await this.saves.backup('automatic').catch((error) => this.fail(error));
  }

  needsSetup() {
    if (!this.project.isInstalled()) throw new Problem('Önce masayı kur', '“Masayı kur” düğmesi gereken her şeyi hazırlar.');
  }

  cloudAddress(text = '') {
    const url = text.trim();
    if (!isCloud(url) || !URL.canParse(url)) throw new Problem('Bağlantı adresi okunamadı', 'Neon’daki “Connect” penceresinden postgresql:// ile başlayan adresin tamamını kopyala.');
    return url;
  }

  actions = {
    open: () => this.open(),

    close: async () => {
      this.step('Masa toplanıyor, oyun kaydediliyor');
      await this.close();
    },

    play: () => open(`http://localhost:${this.port}/`),

    invite: async () => {
      if (!this.server.isRunning) await this.open();
      await this.look(true);
      if (!this.info?.users.length) throw new Problem('Önce kendi hesabını aç', '“Oyuna gir” ile oyunu aç ve ilk sen kaydol. Sonra arkadaşlarını çağırabilirsin.');
      if (!this.info.parties.length) throw new Problem('Önce bir parti kur', 'Arkadaşlarını bir masaya davet edersin. “Oyuna gir” ile oyunu aç ve ilk partini kur.');
      if (!this.usesTailscale() && !this.quick.hasProgram()) {
        this.step('Davet aracı indiriliyor');
        await this.quick.download();
      }
      this.tunnel.stop();
      this.tunnel = this.usesTailscale() ? this.lasting : this.quick;
      this.step('Kapı dışarıya açılıyor');
      this.reachable = null;
      this.slow = false;
      const url = await this.tunnel.start(this.port);
      this.published = '';
      void this.tunnel.watch((works) => void this.reached(url, works), () => (this.slow = true));
    },

    /** From now on invites with the host's own lasting address. */
    tailscale: async () => {
      this.step('Tailscale’e bakılıyor');
      await this.lasting.check();
      this.env.change({ INVITE_WAY: 'tailscale' });
      if (this.quick.url) await this.actions.invite();
    },
    cloudflare: async () => {
      this.env.change({ INVITE_WAY: null });
      if (this.lasting.url) await this.actions.invite();
    },

    uninvite: () => {
      this.tunnel.stop();
      this.reachable = null;
      this.server.tell(null);
    },

    language: async ({ id }) => {
      if (!OFFERED.includes(id)) throw new Problem('Bu dil tanınmıyor');
      const before = chosenLanguage(this.env) ?? DEFAULT;
      this.env.change({ GAME_LANGUAGE: id });
      // The server reads its language when it starts.
      if (id !== before && this.server.isRunning) await this.whileClosed(() => {});
    },

    site: async ({ url = '', own = false }) => {
      this.site.choose(String(url), own === true);
      this.published = '';
      // The server reads which websites may talk to it when it starts.
      if (this.server.isRunning) await this.whileClosed(() => {});
    },

    gmChoose: async ({ id, ...rest }) => {
      this.gm.choose({ id: String(id), ...textsOf(rest) });
      if (id === 'claude') await this.gm.checkSignIn();
      if (this.server.isRunning) await this.whileClosed(() => {});
    },
    gmLocalModels: async (input) => {
      this.step('Yerel yapay zekâya bağlanılıyor');
      return { models: await this.gm.localModels(textsOf(input)) };
    },
    gmSignIn: () => this.gm.signIn(),
    gmCheck: () => this.gm.checkSignIn(),
    gmTest: async () => {
      this.needsSetup();
      this.step('Game Master kısa bir sahne oynuyor');
      return this.gm.rehearse();
    },

    backup: async () => {
      this.needsSetup();
      this.step('Yedek alınıyor');
      if (!(await this.saves.backup('manual'))) throw new Problem('Yedeklenecek bir oyun yok', 'İlk oyunundan sonra yeniden dene.');
    },
    restore: async ({ name }) => {
      this.needsSetup();
      await this.whileClosed(() => {
        this.step('Kayıtlar geri yükleniyor');
        return this.saves.restore(String(name));
      });
    },

    cloudCheck: async ({ url }) => {
      this.needsSetup();
      this.step('Buluta bağlanılıyor');
      const info = await this.saves.info(this.cloudAddress(url)).catch((error) => {
        throw new Problem('Buluta bağlanılamadı', 'Adresin tamamını kopyaladığından emin ol.', error.message);
      });
      return { players: info.users.length, tables: info.parties.map((party) => party.name) };
    },
    cloudUse: async ({ url, copy }) => {
      this.needsSetup();
      const address = this.cloudAddress(url);
      await this.whileClosed(async () => {
        this.step('Kayıtlar buluta taşınıyor');
        if (copy) await this.saves.moveToCloud(address);
        this.env.change({ DATABASE_URL: address });
      });
    },
    cloudLeave: async () => {
      this.needsSetup();
      await this.whileClosed(async () => {
        this.step('Kayıtlar bu bilgisayara getiriliyor');
        await this.saves.moveHome();
        this.env.change({ DATABASE_URL: null });
      });
    },

    password: async ({ username }) => {
      this.needsSetup();
      return { password: await this.saves.newPassword(String(username)) };
    },
    shortcut: () => createShortcut(this.project),
    /** Writes down what helps to find a mistake, and shows the file. */
    report: () => {
      // Writing it is no answer to the problem it tells about, so that one is shown again.
      this.problem = this.reported;
      const { folder, name } = writeReport(this);
      open(folder);
      return { name };
    },
    issue: () => open(issuePage(gameVersion(this.project))),
    update: () => {
      if (this.updates.newer) open(releasePage(this.updates.newer));
    },
    folder: () => {
      mkdirSync(this.saves.folder, { recursive: true });
      open(this.saves.folder);
    },
  };

  /** A saved game brought from elsewhere; it joins the list of backups, from where it can be restored. */
  async upload(stream) {
    if (this.task) throw new Problem('Önceki işlem sürüyor', 'Bitince yeniden dene.');
    this.needsSetup();
    this.task = { id: 'upload', label: 'Dosya okunuyor' };
    this.problem = null;
    const file = this.saves.newFile('uploaded');
    try {
      await pipeline(stream, createWriteStream(file));
      await this.saves.check(file, 'Yedekler klasöründeki .db dosyalarından birini seç.');
      return {};
    } catch (error) {
      rmSync(file, { force: true });
      this.fail(error);
      throw this.problem;
    } finally {
      this.task = null;
    }
  }
}
