// ScrollOverview の見本の年表 2 つ（横: 架空のオープンソースの歩み / 縦: コンピューターの歩み）。
// 出来事の数・文の長さ・大きさをわざと不ぞろいにして、概観の帯の棒と目盛りの間隔が実際の年表らしくばらつくようにする。
import { IconAward, IconCalendarEvent, IconCloud, IconCpu, IconDeviceDesktop, IconDeviceMobile, IconFlag, IconMail, IconNetwork, IconPackage, IconSparkles, IconUsers, IconWorld } from '@tabler/icons-react'
import { IconBox, ScrollOverview } from '@ymasaki/ignite'
import { type ReactNode, useRef } from 'react'

type Kind = 'release' | 'people' | 'event' | 'award' | 'milestone'
const KIND: Record<Kind, { label: string; icon: ReactNode }> = {
  release: { label: 'リリース', icon: <IconPackage /> },
  people: { label: '仲間', icon: <IconUsers /> },
  event: { label: '催し', icon: <IconCalendarEvent /> },
  award: { label: '受賞', icon: <IconAward /> },
  milestone: { label: '節目', icon: <IconFlag /> },
}

interface Happening { kind: Kind; title: string; text?: string; stat?: string }

/** 架空のオープンソースの歩み。出来事のない年・1 件だけの年・節目（stat つきの大きいカード）・件数の多い年を混ぜる */
const HISTORY: Record<number, Happening[]> = {
  1990: [{ kind: 'milestone', title: '最初の公開', text: '学生 3 人が大学のサーバーで公開', stat: '3人' }],
  1992: [{ kind: 'release', title: '0.5', text: '日本語の入力に対応' }],
  1995: [{ kind: 'release', title: '1.0' }, { kind: 'people', title: '貢献者が 10 人に' }],
  1996: [{ kind: 'event', title: '初めての勉強会', text: '大学の講義室に 20 人ほど' }],
  1998: [{ kind: 'release', title: '2.0' }, { kind: 'award', title: 'フリーソフト大賞' }],
  1999: [{ kind: 'release', title: 'Web 版を試作' }, { kind: 'people', title: 'メーリングリスト開設' }, { kind: 'event', title: '海外の会議で発表' }],
  2000: [{ kind: 'milestone', title: '財団を設立', text: '寄付で運営を続けられる形に', stat: '40人' }, { kind: 'release', title: '2.5' }],
  2003: [{ kind: 'people', title: 'レビューの決まりを作る', text: '2 人の承認でマージする' }],
  2005: [{ kind: 'release', title: '3.0 β' }, { kind: 'event', title: '初の年次カンファレンス' }, { kind: 'award', title: '開発者が選ぶ賞' }],
  2006: [{ kind: 'release', title: '3.0', text: 'プラグインの仕組みを入れた' }],
  2008: [{ kind: 'milestone', title: 'スター 1,000', stat: '1,000' }, { kind: 'release', title: 'スマートフォン対応' }],
  2009: [{ kind: 'people', title: '翻訳の有志が集まる' }],
  2010: [{ kind: 'release', title: 'API を公開' }, { kind: 'event', title: 'シンガポールで初の海外大会', text: 'アジアの利用者が集まった' }],
  2012: [
    { kind: 'release', title: '4.0' },
    { kind: 'people', title: 'デザインの有志チーム' },
    { kind: 'award', title: 'グッドデザイン' },
    { kind: 'release', title: '拡張の公式ストア', text: '300 の拡張が並んだ' },
    { kind: 'event', title: '札幌でハッカソン' },
  ],
  2013: [{ kind: 'people', title: '行動規範を定める' }],
  2014: [{ kind: 'release', title: '4.5' }],
  2015: [{ kind: 'milestone', title: '貢献者 300 人', text: '20 か国から参加', stat: '300人' }, { kind: 'release', title: '5.0' }, { kind: 'people', title: '運営の会議を公開' }],
  2017: [{ kind: 'release', title: '音声で操作' }, { kind: 'award', title: '技術書の大賞' }],
  2018: [
    { kind: 'release', title: '多言語に対応', text: '英語・タイ語・ベトナム語' },
    { kind: 'event', title: 'ハノイで大会' },
    { kind: 'people', title: '貢献者の 3 割が海外に' },
    { kind: 'release', title: '6.0' },
  ],
  2020: [{ kind: 'milestone', title: '大会をオンラインへ', text: '世界のどこからでも参加できる形に', stat: '1万人' }, { kind: 'release', title: '7.0' }, { kind: 'event', title: '毎週の配信' }],
  2021: [{ kind: 'release', title: '7.1' }, { kind: 'release', title: 'モバイル版' }],
  2022: [{ kind: 'release', title: 'AI の補完', text: '過去の書き方から続きを提案する' }],
  2024: [{ kind: 'release', title: '8.0' }, { kind: 'award', title: 'アジアのオープンソース賞' }, { kind: 'people', title: '貢献者が 1,000 人に' }, { kind: 'event', title: 'ロンドンで大会' }],
  2025: [{ kind: 'release', title: '8.1' }],
  2026: [{ kind: 'milestone', title: '次の 10 年へ', text: '最初の公開から 36 年', stat: '36年' }, { kind: 'release', title: '9.0' }],
}
const YEARS = Array.from({ length: 37 }, (_, i) => 1990 + i)

/** 横の年表。年の列は出来事の量で幅が変わり（ない年は細く、多い年は 2 列に折り返す）、帯の棒の幅と高さもそれに付いてばらつく */
export function YearTimeline() {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div className="cat-sov">
      <div ref={ref} className="cat-sov-x" tabIndex={0} role="region" aria-label="年表">
        {YEARS.map((y) => {
          const items = HISTORY[y] ?? []
          const major = items.some((h) => h.stat)
          return (
            <section key={y} className={`cat-tl-year${items.length ? '' : ' empty'}${major ? ' major' : ''}`} aria-label={`${y}年`} data-scroll-mark={y} data-scroll-value={items.length}>
              <b className="cat-tl-label">{y}</b>
              <span className="cat-tl-axis" aria-hidden="true"><i /></span>
              {items.length > 0 && (
                <div className="cat-tl-cards">
                  {items.map((h) => (
                    <div key={h.title} className={`cat-tl-card${h.stat ? ' major' : ''}`}>
                      <span className="cat-tl-kind">{KIND[h.kind].icon}{KIND[h.kind].label}</span>
                      {h.stat && <span className="cat-tl-stat">{h.stat}</span>}
                      <b>{h.title}</b>
                      {h.text && <span className="cat-tl-text">{h.text}</span>}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )
        })}
      </div>
      <ScrollOverview target={ref} label="年表の表示位置" />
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
