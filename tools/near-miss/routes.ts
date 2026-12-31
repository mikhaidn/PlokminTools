/** A way up each floor for each fighter, found by solve.ts and tried by climb.test.ts. See route.ts for the letters. */
import type { FighterKind } from '../topping-out/rules.ts';

export const ROUTES: Record<FighterKind, readonly string[]> = {
  rigger: [
    'r.^j}.r.jRrrrrrdrj>}rjRrrR>.',
    '.rdjl}..rjrrrrdrj>j>..rjRrrR>.',
    'rj.l.l>...........lrlrlrlrlrdlrd...........jjlrj.r^..........l.d..l....jj.Rl>...........llR}..ljLlllllllLlllll^..',
    'r..j>.rjrrrrdrjRrrrrR}.dL<..j<lljllll<.lljl<...',
    'rjRrR>.jrRw..r..dd....jrR}..r..jR.',
    'r.jR}...j>.jjr...lljllrrr}...rdrjR}...rjRw..r...j.l{..lj<.j<..jl{..ljLw..l.....',
    'jR..Lw.........rrdrr..r..r.j>>>>><}>R.}...rjxr.lrl.j<..jjrljw..r....',
    'rj>rrjrr}Rrr}...j>rj.>.rrRr>...',
    'rj.Rlrl}....lrjlL}......rljl}...ljL}..lr.lrdrdj^........L.<..ljr.j.{.dl>..ljLlL^...........dd>...jlll{...jL<..ljLw..l.....',
    'r.jRrw..r.........j..llllldlllLlllllldllldljLlllllLl^.',
    'r.jR}j.rj>.jr>R>..r.jr}j.rjrrrL..r<.j.j<j.lj<.lj<.ljlr{..l.jLrR.rr}..r..j>.rjr}..rjrw..r.....',
    'rj>.jRrrrlRr}.Rrw..r.......rL.{.ljL.r.rLw..l.........jr}..jRrrj..>...j>rrjrr}.jjrw..l......lll..lj<lllLl<.',
    'r..j>.rj>.rj>.r.jrw..r.....<L.<..l.j<llljlw..l.......dddrr.',
  ],
  glazier: [
    'rd.drj>.jRrrrrrdrj>>}rjRrr>.',
    '.rdjl}..rjr}..r.j>j>rj>.jRrrR>',
    'r.jRrrdjR..lrrRrl.rdrj>.rrrrjrrrrd>..rR>',
    'rj>.r..rjrrrdr.jrrrrdjRrrL<.dj<llllljLllllLll.',
    'rj>..jRl}.....................jR.jl...w.....y......d..LllllllLl<.LlLa......',
    'r.jR}...r..jr}..rjr}..rj>..rjR....j<j.R<..lj<.jj{..l.j<.jLa....',
    'jL...j..rz...d...rj>ldx..jRx.rrrrRrrrr>.jR.',
    'rjRrr.j>rrrrrR}.rr>...rrrRr>..',
    'rj>..Rlrll}.jlr}........jlR}...lrjll}.dljll>..........................jLljl....j.L{...jlrl{...ljL.j{L<...ljLlla....',
    'rjRrrrRr}.rj>rjrr>..j>rrdrj<lllllld<....ljLllllLll<.',
    'r.jrd>..r.jrd>..rj>.jRd>..rjjrLld<..ljL{..lj<.jLd<..l.j<.jR.jr>..j>.j>..jR>..r.jRrrdrjRr>.',
    'rj>.jRrrRr}.rjRrrrrrrdRr}.jjl.j<.ljLr.r.jrr...w.....t.......jrR}..jRl.RlrrrrdR>rrrjrr}.jrja..........ja.......',
    'rj>.r..j>.js........drlljlL{l.<....ldj<.lrLla.......dddr.',
  ],
};
