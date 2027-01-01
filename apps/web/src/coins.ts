/** What each of so many gets of a sum split evenly: whole GP, and with `silver` tenths of them too. The rest stays with whoever splits it. */
export const shareOf = (gp: number, shares: number, silver: boolean): number => (silver ? Math.floor(Math.round(gp * 10) / shares) / 10 : Math.floor(gp / shares));
