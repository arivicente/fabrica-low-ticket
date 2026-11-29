import { execSync } from 'child_process';
import path from 'path';

export class BitbucketService {
  constructor(config = {}) {
    this.username = config.username || process.env.BITBUCKET_USERNAME || '';
    this.appPassword = config.appPassword || process.env.BITBUCKET_APP_PASSWORD || '';
    this.workspace = config.workspace || process.env.BITBUCKET_WORKSPACE || '';
  }

  isConfigured() {
    return Boolean(this.username && this.appPassword && this.workspace);
  }

  /**
   * Cria repositório no Bitbucket via REST API v2
   */
  async createRepository(repoSlug, isPrivate = true) {
    if (!this.isConfigured()) {
      console.log(`⚠️ [BITBUCKET API] Credenciais não configuradas. Simulando criação do repo "${repoSlug}".`);
      return {
        simulated: true,
        repoSlug,
        cloneUrl: `https://bitbucket.org/mock-workspace/${repoSlug}.git`
      };
    }

    const url = `https://api.bitbucket.org/2.0/repositories/${this.workspace}/${repoSlug}`;
    const authHeader = 'Basic ' + Buffer.from(`${this.username}:${this.appPassword}`).toString('base64');

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': authHeader,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        scm: 'git',
        is_private: isPrivate,
        description: `Oferta modelada automaticamente pelo SpyEngine: ${repoSlug}`
      })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(`Falha ao criar repositório no Bitbucket: ${JSON.stringify(data)}`);
    }

    const cloneUrl = `https://${this.username}:${this.appPassword}@bitbucket.org/${this.workspace}/${repoSlug}.git`;
    console.log(`✅ Repositório "${repoSlug}" criado com sucesso no Bitbucket!`);
    return {
      simulated: false,
      repoSlug,
      cloneUrl,
      htmlUrl: data.links?.html?.href
    };
  }

  /**
   * Inicializa git local, commita e faz push para o Bitbucket
   */
  pushLocalToBitbucket(localDir, repoSlug, cloneUrl) {
    try {
      console.log(`🚀 Inicializando Git em ${localDir}...`);
      execSync('git init', { cwd: localDir, stdio: 'pipe' });
      execSync('git branch -M main', { cwd: localDir, stdio: 'pipe' });
      execSync('git add .', { cwd: localDir, stdio: 'pipe' });
      execSync('git commit -m "feat: initial modeled sales page and assets"', { cwd: localDir, stdio: 'pipe' });

      if (cloneUrl && !cloneUrl.includes('mock-workspace')) {
        execSync(`git remote add origin ${cloneUrl}`, { cwd: localDir, stdio: 'pipe' });
        execSync('git push -u origin main', { cwd: localDir, stdio: 'pipe' });
        console.log(`✅ Deploy no Bitbucket concluído!`);
      } else {
        console.log(`ℹ️ Git local inicializado e commitado. Aguardando conexão do remote Bitbucket.`);
      }

      return { success: true };
    } catch (err) {
      console.error(`❌ Erro no Git Push: ${err.message}`);
      return { success: false, error: err.message };
    }
  }
}
