/** A way up each floor for each fighter, found by solve.ts and tried by climb.test.ts. See route.ts for the letters. */
import type { FighterKind } from '../topping-out/rules.ts';

export const ROUTES: Record<FighterKind, readonly string[]> = {
  rigger: [
    'j>.dddj>.jRrrrrrdrj>}rjRrR>.',
    '.rjl}..rlrdjl}..rdj>R>.rjRrrrr>..',
    'jRrrl.Rl>..........l.rl...d.dd.jR.lj>...........jllllLllll^.........l.j<..',
    'j>.r.j>.jRrrrrrdRr>..j>dL{..ljLlllldrlljllll<...',
    '.rjRrrR..>...rjRw..rd...j.r}..r..jR>',
    'jRlRl.ldl}...rj>.jRlj.ll.dr}...r.jr}..r.jRw..r...j.l{..lj<.j<..jl{..ljLw..l.....',
    'jR..L.w.........rrrr..r.dr...r...dxr.djrr.}...rjjr.Lw..r.....',
    'rj>rrjrr.}rR>.rrRrr}..rrrRr>.',
    '.jRlL..^............................jRlRl...>.............rjl>............j}.ldw..r.......RlLllll}...llldjj.j<..........ldj<....jjljd}...jjlLd{...jl{..l.jLw..l....',
    '.rjRrrrRw..r.........jl}.lj<<^<{jlllll<.........ljL<..',
    '.r.jR}r.rr.rjr}R>jR.j>j.rrrrrjRrL.r<..ljL{..lj<.l<j<.jlr{..l.jLrR.rr}..r..j>.rjrr}...r.jrw..r....',
    'j>.rjRrrRrr}.rjRw..r.......Rr<..ljLrr.rLw..ll......j.R}.rjRrrR..>.Rrrrrrrr.rjjw..l......lll..l.j<lljl<',
    'j>.rj>.j>..j>.jrw..r........jr{.l...j<lrlLlrw..l......dddrr.',
  ],
  glazier: [
    'j>.lr.dr.jRrrrrdrrj>^}rjRrr>',
    'jL.rrrR}..r..rj>.dR>>>>}.rjRrR.',
    '.rddjRrL....rl.ll.llr....d.jR.j....Rrrr>...rj>rrrrrjrr}..rjRrr>',
    'j>.r.j>.jrrrdrr.jRrrrlrlr.Ll<.jlllL<..l..jlrl<...',
    '.rjRllRll>..........lllr....jRljlrrlw.....y.....d.>LlllLll<...j.La......',
    'j>.jll..}...j>.jR.l.jlll.}...rjRlj.dl}...r.jR....L<j.R<..lj<.lj<.jl.{..ljLa....',
    'jL...j..rz...d...rj>.dx..dr.rrRlw.....r....',
    '.rj>lrjrrrrrrrd>drrrr}.rrrrrdr>',
    'ljjrllw.....r........l..l.rlllLw.....r...........ldrjlr>............lld.jj.jl.^.........d..j<......dd..j.L<.........l..l}....jL}..lll>.......lj}.L<..l.jL}...ljR.{..<...ljLllL{lLa....',
    '.r.jRrrrRl}.j>>rrrrjrr>...wjllllllldlLla.......Ll<.',
    '.r.jrd>..rjrd>R>.j>.j.j>..rjRrL.r{..jL<..l.j<j.l<.ljld<..ljjlRr}..r..rjRrd>.rrj>.jRrrdrjRr>.',
    'j>.rjRrrlR>..jRrrrrrrrdRrrrrrrRjr...Lrl.l.<.....l.jLrrl.L.ldljjrrrR>..jLrllRrl.rrld>rRrrrrrRrrrrla...........j<..lllLl<..',
    'j>.rj>.j>..js.......drll.jl{Lr<..l..j<.lljlra.........dr.',
  ],
};
