import { describe, expect, it } from 'vitest'
import { arenaSchema, checkArena, countCommands, parseProgram, predictedEnd, runProgram } from '@/lib/robot/arena'

const A = (o: Record<string, unknown>) => arenaSchema.parse(o)
const P = (v: unknown) => parseProgram(v)
const F = { op: 'F' }, L = { op: 'L' }, R = { op: 'R' }

describe('S106 robot arena', () => {
  const maze = A({ cols: 4, rows: 3, cells: { '1,0': 'WALL', '1,1': 'WALL', '3,2': 'GOAL' }, start: { x: 0, y: 0, dir: 'S' } })
  it('reaches the goal through the maze; crashing into a wall or the edge fails', () => {
    const ok = runProgram(maze, P([F, F, L, F, F, F]))
    expect(ok).toMatchObject({ ok: true, reason: 'OK', end: { x: 3, y: 2 } })
    expect(runProgram(maze, P([L, F])).reason).toBe('CRASH') // east from (0,0) = wall
    expect(runProgram(maze, P([R, F])).reason).toBe('CRASH') // west = edge
    expect(runProgram(maze, P([F, F])).reason).toBe('NOT_AT_GOAL')
  })
  it('repeat / if / repeat-until (blocks must be allowed)', () => {
    const prog = P([{ op: 'REPEAT', n: 2, body: [F] }, L, { op: 'UNTIL', cond: 'AT_GOAL', body: [F] }])
    expect(runProgram(maze, prog).reason).toBe('NOT_ALLOWED')
    expect(runProgram({ ...maze, blocks: true }, prog).ok).toBe(true)
    expect(countCommands(prog)).toBe(5)
    expect(runProgram({ ...maze, blocks: true, maxCommands: 4 }, prog).reason).toBe('TOO_MANY_COMMANDS')
  })
  it('a program that never ends is stopped', () => {
    const open = A({ cols: 3, rows: 3, cells: { '2,2': 'GOAL' }, blocks: true })
    expect(runProgram(open, P([{ op: 'UNTIL', cond: 'AT_GOAL', body: [L] }])).ok).toBe(false)
  })
  it('collect every thing', () => {
    const c = A({ cols: 4, rows: 3, cells: { '1,0': 'ITEM', '3,0': 'ITEM' }, goal: 'COLLECT', moves: ['F', 'PICK'] })
    expect(runProgram(c, P([F, { op: 'PICK' }, F, F]))).toMatchObject({ ok: false, reason: 'ITEMS_LEFT', picked: 1, items: 2 })
    expect(runProgram(c, P([F, { op: 'PICK' }, F, F, { op: 'PICK' }])).ok).toBe(true)
  })
  it('follow the line with sensors (a general line follower on the grid)', () => {
    const line = A({ cols: 4, rows: 3, goal: 'FOLLOW', blocks: true, start: { x: 0, y: 0, dir: 'E' }, cells: { '0,0': 'LINE', '1,0': 'LINE', '1,1': 'LINE', '1,2': 'LINE', '2,2': 'LINE', '3,2': 'GOAL' } })
    const follower = P([{ op: 'UNTIL', cond: 'AT_GOAL', body: [{ op: 'IF', cond: 'LINE_AHEAD', then: [F], else: [{ op: 'IF', cond: 'LINE_RIGHT', then: [R], else: [L] }] }] }])
    expect(runProgram(line, follower).ok).toBe(true)
    expect(runProgram(line, P([R, F])).reason).toBe('LEFT_LINE')
  })
  it('the program from the browser is never trusted', () => {
    expect(P([{ op: 'JUMP' }, { op: 'REPEAT', n: 999, body: [F] }, 'x', null])).toEqual([{ op: 'REPEAT', n: 20, body: [{ op: 'F' }] }])
    let deep: unknown = [F]; for (let k = 0; k < 10; k++) deep = [{ op: 'REPEAT', n: 2, body: deep }]
    expect(JSON.stringify(P(deep)).length).toBeLessThan(400)
  })
  it('predict mode and editor checks', () => {
    const pr = A({ cols: 5, rows: 5, mode: 'PREDICT', program: [F, F, R, F], start: { x: 0, y: 0, dir: 'E' } })
    expect(predictedEnd(pr)).toEqual({ x: 2, y: 1 })
    expect(checkArena(maze)).toEqual([])
    expect(checkArena(A({ cells: { '0,0': 'WALL' } })).join('|')).toContain('wall')
    expect(checkArena(A({ goal: 'COLLECT' })).join('|')).toContain('pick up')
  })
})
