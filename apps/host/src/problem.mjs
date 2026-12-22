/**
 * Something the host has to know. The title and the help are for people, and the
 * page translates them, so what varies in them goes in `values`; the detail stays
 * folded away, as it came.
 */
export class Problem extends Error {
  constructor(title, help = '', detail = '', values = {}) {
    super(title);
    this.name = 'Problem';
    this.title = title;
    this.help = help;
    this.detail = String(detail).trim().slice(-4000);
    this.values = values;
  }

  static from(error) {
    if (error instanceof Problem) return error;
    return new Problem('Beklenmeyen bir sorun çıktı', 'Bir kez daha dene. Sürerse aşağıdaki ayrıntıyı oyunu kuran kişiye gönder.', error?.stack ?? error);
  }

  toJSON() {
    return { title: this.title, help: this.help, detail: this.detail, values: this.values };
  }
}
