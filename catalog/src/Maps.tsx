// 「年表とツリー」のページ。長い・広い中身を見渡す図をまとめる。
// 年表はスクロール枠に ScrollMap（スクロールのミニマップ。旧名 ScrollOverview）を並べ、ツリーと自由な配置は Canvas（右下に拡大縮小の面の縮図）に置く。
import { DiagramSpecs } from './Diagram'
import { Case, Page, Spec } from './kit'
import { EraChronicle, StackTimeline, YearTimeline } from './Timelines'

export function MapsPage({ target }: { target?: string | null }) {
  const p = 'maps'
  return (
    <Page page={p} target={target}>
      <Spec page={p} id="chronicle">
        <Case label="横の ScrollMap に縮図 ChronicleMap を重ねる" fill><YearTimeline /></Case>
      </Spec>
      <Spec page={p} id="eras">
        <Case label="縦の ScrollMap（axis=&quot;y&quot;）と量の棒" fill><EraChronicle /></Case>
      </Spec>
      <Spec page={p} id="stack">
        <Case label="窓が縦横に動く ScrollMap（axis=&quot;both&quot;）" fill><StackTimeline /></Case>
      </Spec>
      <DiagramSpecs page={p} />
    </Page>
  )
}
