// 年表の見本 2 つ。横: Chronicle（年に比例した帯と出来事）と ScrollOverview / 縦: 年代ごとのカードと縦の ScrollOverview。
import { IconCloud, IconCpu, IconDeviceDesktop, IconDeviceMobile, IconMail, IconNetwork, IconPackage, IconServer, IconSparkles, IconUsers, IconWorld } from '@tabler/icons-react'
import { Chronicle, ChronicleMap, type ChronicleEra, type ChronicleEvent, type ChronicleSpan, IconBox, ScrollOverview } from '@ymasaki/ignite'
import { type ReactNode, useRef } from 'react'

const ICON = { cpu: <IconCpu />, server: <IconServer />, desktop: <IconDeviceDesktop />, world: <IconWorld />, mobile: <IconDeviceMobile />, cloud: <IconCloud />, ai: <IconSparkles /> }

/** コンピューターの歩みの帯。行（row）は 24px 単位で、帯どうしと出来事が重ならないように置いている */
const SPANS: ChronicleSpan[] = [
  { key: 'pc', label: 'パーソナル・コンピューター', from: 1977, to: 2030, lead: 1972, row: 7, tone: 'soft', icon: ICON.desktop },
  { key: 'main', label: 'メインフレーム', from: 1964, to: 1990, years: 'from', lead: 1958, tail: 2004, row: 10, icon: ICON.server },
  { key: 'cloud', label: 'クラウド', from: 2006, to: 2030, row: 10, tone: 'soft', icon: ICON.cloud },
  { key: 'tube', label: '真空管の計算機', from: 1943, to: 1959, row: 12.8, tone: 'ink', icon: ICON.cpu },
  { key: 'arpa', label: 'ARPANET', from: 1969, to: 1990, row: 12.8, tone: 'muted', years: 'from' },
  { key: 'net', label: 'インターネット', from: 1991, to: 2030, row: 12.8, icon: ICON.world, years: 'none' },
  { key: 'phone', label: '携帯電話', from: 1985, to: 2007, row: 16, tone: 'ink', years: 'from' },
  { key: 'smart', label: 'スマートフォン', from: 2007, to: 2030, row: 16, icon: ICON.mobile },
  { key: 'dl', label: '深層学習', from: 2012, to: 2030, lead: 2006, row: 19, icon: ICON.ai },
  { key: 'gen', label: '生成 AI', from: 2022, to: 2030, row: 21.4, tone: 'soft' },
]

/** 出来事。上の段は縦書きで詰めて並べ、帯のすき間には横書きを置く */
const EVENTS: ChronicleEvent[] = [
  { key: 'eniac', at: 1946, label: '汎用電子計算機の公開', row: 1.2, length: 4.3 },
  { key: 'univac', at: 1951, label: '商用の計算機', row: 1.2, length: 4.3 },
  { key: 'ic', at: 1958, label: '集積回路の発明', row: 1.2, length: 4.3, tone: 'pri' },
  { key: 'mouse', at: 1968, label: 'マウスの公開デモ', row: 1.2, length: 4.3 },
  { key: 'calc', at: 1979, label: '表計算ソフト', row: 1.2, length: 4.3 },
  { key: 'ibm', at: 1981, label: '事務向けの標準機', row: 1.2, length: 4.3 },
  { key: 'gui', at: 1984, label: '窓とマウスの画面', row: 1.2, length: 4.3, tone: 'pri' },
  { key: 'www', at: 1989, label: 'Web の提案', row: 1.2, length: 4.3 },
  { key: 'home', at: 1995, label: '家庭にネット', row: 1.2, length: 4.3, tone: 'pri' },
  { key: 'search', at: 1998, label: 'リンクで順位を決める検索', row: 1.2, length: 4.3 },
  { key: 'wiki', at: 2001, label: 'みんなで書く百科事典', row: 1.2, length: 4.3 },
  { key: 'image', at: 2012, label: '画像認識で圧勝', row: 1.2, length: 4.3 },
  { key: 'go', at: 2016, label: '囲碁 AI', row: 1.2, length: 4.3 },
  { key: 'paper', at: 2017, label: 'Transformer', row: 1.2, length: 4.3 },
  { key: 'chat', at: 2022, label: '対話型 AI の公開', row: 1.2, length: 4.3, tone: 'pri' },
  { key: 'edsac', at: 1949, label: 'プログラムを記憶装置に入れて動かす', row: 8.3, direction: 'horizontal' },
  { key: 'mail', at: 1971, label: '@ を使った電子メール', row: 8.3, direction: 'horizontal' },
  { key: 'site', at: 1991, label: '最初の Web サイト', row: 11.3, direction: 'horizontal' },
  { key: 'tr', at: 1947, label: 'トランジスタの発明', row: 14.2, length: 4, tone: 'pri' },
  { key: 'cpu', at: 1971, label: 'マイクロプロセッサ', row: 14.2, length: 4.6 },
  { key: 'imode', at: 1999, label: '携帯で Web とメール', row: 17.3, direction: 'horizontal' },
  { key: 'store', at: 2008, label: 'アプリの配布ストア', row: 17.3, direction: 'horizontal' },
]
const ERAS_BG: ChronicleEra[] = [
  { key: 'dotcom', label: 'ドットコム・バブル', from: 1995, to: 2001 },
  { key: 'covid', label: 'コロナ禍', from: 2020, to: 2023 },
]

/** 年表と縮図に同じものを渡す */
const CHRONICLE = { from: 1940, to: 2030, rows: 23, yearWidth: 32, spans: SPANS, events: EVENTS, eras: ERAS_BG }

/** 横の年表（Chronicle）と、下の概観の帯。帯には同じデータの縮図（ChronicleMap）を重ね、窓が囲む範囲と本文に見えている範囲が一致する。目盛りは Chronicle が 10 年ごとの線に付ける data-scroll-mark */
export function YearTimeline() {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div className="cat-sov">
      <div ref={ref} className="cat-sov-x" tabIndex={0} role="region" aria-label="年表">
        <Chronicle label="コンピューターの歩み" {...CHRONICLE} />
      </div>
      <ScrollOverview target={ref} label="年表の表示位置" size={72}>
        <ChronicleMap {...CHRONICLE} />
      </ScrollOverview>
    </div>
  )
}

interface Moment { y: number; title: string; text?: string; icon: ReactNode; major?: boolean }
interface Era { decade: number; summary: string; moments: Moment[] }

/** コンピューターの歩み。年代ごとに出来事の数と文の長さを変える */
const ERAS: Era[] = [
  { decade: 1960, summary: '大型機と、つながる計算機の始まり', moments: [
    { y: 1964, title: '互換性のある大型機のシリーズ', text: '機種を替えてもソフトを書き直さずに済むようになった', icon: <IconCpu /> },
    { y: 1968, title: 'マウスと画面の共同編集の公開デモ', icon: <IconDeviceDesktop /> },
    { y: 1969, title: 'ARPANET の最初の接続', text: '離れた 4 つの拠点を結んだ。のちのインターネットの始まり', icon: <IconNetwork />, major: true },
  ] },
  { decade: 1970, summary: '計算機が机の上へ', moments: [
    { y: 1971, title: '1 枚のチップのマイクロプロセッサ', icon: <IconCpu />, major: true, text: '計算の中心が指先ほどの部品に収まった' },
    { y: 1971, title: '@ を使った電子メール', icon: <IconMail /> },
    { y: 1977, title: '組み立て済みのパソコンが相次いで発売', text: '箱から出してすぐ使える', icon: <IconDeviceDesktop /> },
    { y: 1979, title: 'パソコン向けの表計算ソフト', icon: <IconPackage /> },
  ] },
  { decade: 1980, summary: '窓とマウスの時代', moments: [
    { y: 1981, title: '事務向けパソコンの標準機', icon: <IconDeviceDesktop /> },
    { y: 1984, title: '窓とマウスで操る画面が一般向けに', text: '文字を打ち込む代わりに、見えているものを指して操作する', icon: <IconDeviceDesktop />, major: true },
    { y: 1989, title: 'World Wide Web の提案', icon: <IconWorld /> },
  ] },
  { decade: 1990, summary: 'Web が誰のものにもなる', moments: [
    { y: 1991, title: '最初の Web サイトを公開', icon: <IconWorld /> },
    { y: 1993, title: '画像を文中に表示するブラウザ', text: 'Web が文字の資料から雑誌のような見た目へ', icon: <IconWorld /> },
    { y: 1995, title: 'インターネットが家庭へ', text: '電話回線で家からつながる人が一気に増えた', icon: <IconNetwork />, major: true },
    { y: 1998, title: 'リンクの数で順位を決める検索', icon: <IconWorld /> },
    { y: 1999, title: '携帯電話で Web とメール', text: '日本で先に広まった', icon: <IconDeviceMobile /> },
  ] },
  { decade: 2000, summary: '書く Web と、手のひらの計算機', moments: [
    { y: 2001, title: '誰でも書ける百科事典', icon: <IconWorld /> },
    { y: 2005, title: '動画の共有サイト', icon: <IconWorld /> },
    { y: 2006, title: '時間貸しのサーバー', text: '必要な分だけ借りるクラウドの始まり', icon: <IconCloud /> },
    { y: 2007, title: '指で触れて操るスマートフォン', text: '電話・音楽・Web が 1 台に。画面を指で操る', icon: <IconDeviceMobile />, major: true },
    { y: 2008, title: 'アプリの配布ストア', icon: <IconDeviceMobile /> },
    { y: 2008, title: 'オープンなスマートフォンの OS', icon: <IconDeviceMobile /> },
  ] },
  { decade: 2010, summary: '深層学習が花開く', moments: [
    { y: 2010, title: '板状のタブレット', icon: <IconDeviceMobile /> },
    { y: 2012, title: '深層学習が画像認識の競技で大差の勝利', icon: <IconSparkles />, major: true, text: 'それまでの手法の誤りをほぼ半分にした' },
    { y: 2016, title: '囲碁の AI が世界の第一人者に勝つ', icon: <IconSparkles /> },
    { y: 2017, title: 'Transformer の論文', text: 'いまの言語モデルの土台', icon: <IconSparkles /> },
  ] },
  { decade: 2020, summary: '対話する AI', moments: [
    { y: 2020, title: '仕事と学校がオンラインへ', icon: <IconUsers /> },
    { y: 2022, title: '対話型の AI が一般に公開', text: '公開から 2 か月で利用者が 1 億人に達したと報じられた', icon: <IconSparkles />, major: true },
    { y: 2023, title: '画像も読む言語モデル', icon: <IconSparkles /> },
  ] },
]

/** 縦の年表。年代の見出しは上に残り、縦の軸に年・点・カードを並べる。節目は主要色の地で大きく */
export function EraChronicle() {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div className="cat-sov y">
      <div ref={ref} className="cat-sov-y" tabIndex={0} role="region" aria-label="年代の年表">
        {ERAS.map((e) => (
          <section key={e.decade} className="cat-era" data-scroll-mark={`${e.decade}年代`} data-scroll-value={e.moments.length} aria-label={`${e.decade}年代`}>
            <header className="cat-era-head">
              <span className="cat-era-num">{e.decade}<small>年代</small></span>
              <span className="cat-era-sum">{e.summary}</span>
            </header>
            <ol className="cat-era-list">
              {e.moments.map((m) => (
                <li key={m.title} className={m.major ? 'major' : undefined}>
                  <time>{m.y}</time>
                  <span className="cat-era-dot" aria-hidden="true" />
                  <div className="cat-era-card">
                    <IconBox>{m.icon}</IconBox>
                    <div>
                      <b>{m.title}</b>
                      {m.text && <span className="cat-era-text">{m.text}</span>}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <ScrollOverview target={ref} axis="y" label="年代の年表の表示位置" />
    </div>
  )
}
