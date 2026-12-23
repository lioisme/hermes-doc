<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'
import { HOME } from '../../i18n/home'
import { pageKey, type Lang } from '../../utils/paths'
import { CREDENTIAL_POLICIES, ROUTING_STRATEGIES } from '../../data/drivers'
import { SITE } from '../../data/site'
import { ADMIN_SHOTS } from '../../data/shots'
import HeroDiagram from './HeroDiagram.vue'
import StatStrip from './StatStrip.vue'
import FeatureGrid from './FeatureGrid.vue'
import ScreenshotGallery from './ScreenshotGallery.vue'
import RequestPipeline from './RequestPipeline.vue'
import ComparisonTable from './ComparisonTable.vue'
import MigrationCards from './MigrationCards.vue'
import CopyButton from './CopyButton.vue'

const { lang } = useData()
const c = computed(() => HOME[lang.value] || HOME.en)
const href = (key: Parameters<typeof pageKey>[1]) => withBase(pageKey(lang.value as Lang, key))

const docker = `docker run -d --name hermes-router \\
  -p 2017:2017 -v hermes-router-data:/data \\
  ghcr.io/lioisme/hermes-router:latest`

const curl = `curl http://127.0.0.1:2017/v1/chat/completions \\
  -H "Authorization: Bearer sk-…" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"my-model","messages":[{"role":"user","content":"Hello"}]}'`

const ops = `curl -fsS http://127.0.0.1:2017/ready
curl -fsS http://127.0.0.1:2017/metrics
hermes-router migrate --db /data/hermes-router.db`
</script>

<template>
  <main class="hr-home">
    <section class="hr-hero">
      <div class="hr-container hr-hero__grid">
        <div class="hr-hero__copy">
          <p class="hr-eyebrow"><span class="hr-pulse" aria-hidden="true"></span>{{ c.eyebrow }}</p>
          <h1 class="hr-display">
            <span>{{ c.titleA }}</span>
            <span class="hr-display__accent">{{ c.titleB }}</span>
          </h1>
          <p class="hr-lead">{{ c.lead }}</p>
          <div class="hr-actions">
            <a class="hr-btn hr-btn--primary" :href="href('quick')">
              {{ c.ctaPrimary }} <span aria-hidden="true">→</span>
            </a>
            <a class="hr-btn hr-btn--ghost" :href="SITE.demo" target="_blank" rel="noopener noreferrer">
              {{ c.ctaSecondary }} <span aria-hidden="true">↗</span>
            </a>
          </div>
          <p class="hr-meta">{{ c.meta }}</p>
        </div>

        <div class="hr-hero__visual">
          <HeroDiagram :clients="c.diagram.clients" :providers="c.diagram.providers" :caption="c.diagram.caption" />
          <div class="hr-term">
            <div class="hr-term__bar">
              <span class="hr-term__label">shell</span>
              <CopyButton :text="docker" />
            </div>
            <pre tabindex="0"><code><span class="hr-term__prompt">$</span> {{ docker }}</code></pre>
          </div>
        </div>
      </div>
      <div class="hr-container"><StatStrip :items="c.stats" /></div>
    </section>

    <section id="problem" class="hr-section">
      <div class="hr-container">
        <p class="hr-kicker">{{ c.problem.kicker }}</p>
        <div class="hr-split">
          <h2>{{ c.problem.title }}</h2>
          <p class="hr-section__lead">{{ c.problem.lead }}</p>
        </div>
        <div class="hr-problem">
          <article v-for="(item, i) in c.problem.items" :key="item.title">
            <span class="hr-problem__num">{{ String(i + 1).padStart(2, '0') }}</span>
            <h3>{{ item.title }}</h3>
            <p>{{ item.body }}</p>
          </article>
        </div>
        <p class="hr-statement">{{ c.problem.conclusion }}</p>
      </div>
    </section>

    <section id="features" class="hr-section hr-section--tint">
      <div class="hr-container">
        <p class="hr-kicker">{{ c.features.kicker }}</p>
        <div class="hr-split">
          <h2>{{ c.features.title }}</h2>
          <p class="hr-section__lead">{{ c.features.lead }}</p>
        </div>
        <FeatureGrid :items="c.features.items" />
      </div>
    </section>

    <section id="console" class="hr-section">
      <div class="hr-container">
        <p class="hr-kicker">{{ c.gallery.kicker }}</p>
        <div class="hr-split">
          <h2>{{ c.gallery.title }}</h2>
          <p class="hr-section__lead">{{ c.gallery.lead }}</p>
        </div>
        <ScreenshotGallery :tabs="c.gallery.tabs" :captions="c.gallery.captions" :note="c.gallery.note" />
      </div>
    </section>

    <section id="operator" class="hr-section hr-section--tint">
      <div class="hr-container">
        <p class="hr-kicker">{{ c.console.kicker }}</p>
        <div class="hr-split">
          <h2>{{ c.console.title }}</h2>
          <p class="hr-section__lead">{{ c.console.lead }}</p>
        </div>
        <ScreenshotGallery
          :tabs="c.console.tabs"
          :captions="c.console.captions"
          :note="c.console.note"
          :shots="ADMIN_SHOTS"
        />
      </div>
    </section>

    <section id="request-path" class="hr-section">
      <div class="hr-container">
        <p class="hr-kicker">{{ c.pipeline.kicker }}</p>
        <div class="hr-split">
          <h2>{{ c.pipeline.title }}</h2>
          <p class="hr-section__lead">{{ c.pipeline.lead }}</p>
        </div>
        <RequestPipeline :steps="c.pipeline.steps" :note="c.pipeline.note" />
      </div>
    </section>

    <section id="routing" class="hr-section hr-section--tint">
      <div class="hr-container hr-routing">
        <div>
          <p class="hr-kicker">{{ c.routing.kicker }}</p>
          <h2>{{ c.routing.title }}</h2>
          <p class="hr-section__lead">{{ c.routing.lead }}</p>
          <p class="hr-minihead">{{ c.routing.strategiesTitle }}</p>
          <ul class="hr-chips">
            <li v-for="s in ROUTING_STRATEGIES" :key="s"><code>{{ s }}</code></li>
            <li v-for="s in CREDENTIAL_POLICIES" :key="s"><code>{{ s }}</code></li>
          </ul>
          <a class="hr-textlink" :href="href('routing')">{{ c.routing.link }} <span aria-hidden="true">→</span></a>
        </div>
        <div class="hr-states">
          <p class="hr-minihead">{{ c.routing.statesTitle }}</p>
          <ul>
            <li v-for="state in c.routing.states" :key="state.name">
              <span class="hr-state" :data-state="state.name" aria-hidden="true"></span>
              <code>{{ state.name }}</code>
              <p>{{ state.body }}</p>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <section id="operations" class="hr-section">
      <div class="hr-container hr-ops">
        <div>
          <p class="hr-kicker">{{ c.operate.kicker }}</p>
          <h2>{{ c.operate.title }}</h2>
          <p class="hr-section__lead">{{ c.operate.lead }}</p>
          <ul class="hr-ops__list">
            <li v-for="point in c.operate.points" :key="point.title">
              <h3>{{ point.title }}</h3>
              <p>{{ point.body }}</p>
            </li>
          </ul>
          <a class="hr-textlink" :href="href('operate')">{{ c.operate.link }} <span aria-hidden="true">→</span></a>
        </div>
        <div class="hr-term hr-term--tall">
          <div class="hr-term__bar">
            <span class="hr-term__label">ops</span>
            <CopyButton :text="ops" />
          </div>
          <pre tabindex="0"><code><span class="hr-term__prompt">$</span> curl -fsS http://127.0.0.1:2017/ready
<span class="hr-term__prompt">$</span> curl -fsS http://127.0.0.1:2017/metrics
<span class="hr-term__prompt">$</span> hermes-router migrate --db /data/hermes-router.db</code></pre>
          <p class="hr-term__note">/health · /ready · /metrics · offline migrate</p>
        </div>
      </div>
    </section>

    <section id="compare" class="hr-section">
      <div class="hr-container">
        <p class="hr-kicker">{{ c.compare.kicker }}</p>
        <div class="hr-split">
          <h2>{{ c.compare.title }}</h2>
          <p class="hr-section__lead">{{ c.compare.lead }}</p>
        </div>
        <ComparisonTable
          :hermes="c.compare.hermes"
          :typical="c.compare.typical"
          :rows="c.compare.rows"
          :footnote="c.compare.footnote"
        />
      </div>
    </section>

    <section id="migrate" class="hr-section hr-section--tint">
      <div class="hr-container">
        <p class="hr-kicker">{{ c.migrate.kicker }}</p>
        <div class="hr-split">
          <h2>{{ c.migrate.title }}</h2>
          <p class="hr-section__lead">{{ c.migrate.lead }}</p>
        </div>
        <MigrationCards
          :cards="c.migrate.cards"
          :hrefs="[href('newapi'), href('sub2api'), href('oneapi')]"
        />
      </div>
    </section>

    <section id="quickstart" class="hr-section">
      <div class="hr-container">
        <p class="hr-kicker">{{ c.quickstart.kicker }}</p>
        <div class="hr-split">
          <h2>{{ c.quickstart.title }}</h2>
          <p class="hr-section__lead">{{ c.quickstart.lead }}</p>
        </div>
        <div class="hr-quick">
          <article>
            <span class="hr-quick__num">01</span>
            <h3>{{ c.quickstart.steps[0].title }}</h3>
            <p>{{ c.quickstart.steps[0].body }}</p>
            <div class="hr-term hr-term--small">
              <div class="hr-term__bar"><span class="hr-term__label">docker</span><CopyButton :text="docker" /></div>
              <pre tabindex="0"><code>{{ docker }}</code></pre>
            </div>
          </article>
          <article>
            <span class="hr-quick__num">02</span>
            <h3>{{ c.quickstart.steps[1].title }}</h3>
            <p>{{ c.quickstart.steps[1].body }}</p>
            <div class="hr-quick__chain" aria-hidden="true">
              <span>Provider</span><i>→</i><span>Upstream</span><i>→</i><span>Platform</span><i>→</i><span>Key</span>
            </div>
          </article>
          <article>
            <span class="hr-quick__num">03</span>
            <h3>{{ c.quickstart.steps[2].title }}</h3>
            <p>{{ c.quickstart.steps[2].body }}</p>
            <div class="hr-term hr-term--small">
              <div class="hr-term__bar"><span class="hr-term__label">curl</span><CopyButton :text="curl" /></div>
              <pre tabindex="0"><code>{{ curl }}</code></pre>
            </div>
          </article>
        </div>
        <p class="hr-footnote">{{ c.quickstart.note }}</p>
        <a class="hr-textlink" :href="href('quick')">{{ c.quickstart.link }} <span aria-hidden="true">→</span></a>
      </div>
    </section>

    <section class="hr-final">
      <div class="hr-container">
        <p class="hr-kicker">Hermes Router · {{ SITE.version }}</p>
        <h2>{{ c.final.title }}</h2>
        <p class="hr-section__lead">{{ c.final.lead }}</p>
        <div class="hr-actions">
          <a class="hr-btn hr-btn--primary" :href="href('quick')">{{ c.final.primary }} <span aria-hidden="true">→</span></a>
          <a class="hr-btn hr-btn--ghost" :href="SITE.repo" target="_blank" rel="noopener noreferrer">
            {{ c.final.secondary }} <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </section>
  </main>
</template>
