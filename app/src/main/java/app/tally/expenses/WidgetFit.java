package app.tally.expenses;

/**
 * What fits a home-screen widget: which parts it shows at a size, and how large its text is. Plain arithmetic, in dp;
 * text sizes come in as the phone shows them, its own text size already in them. When room runs out the extras go
 * first ("Spent today", a category's name), then text shrinks, to {@link #MIN} of its normal size at least, and a
 * figure as far as it must: it is never cut.
 */
final class WidgetFit {
    /** A line of text is about 1.33 sizes tall. */
    static final float LINE = 1.33f;
    /** Text shrinks to this much of its normal size, and only this much below the phone's before a line goes instead. */
    static final float MIN = 0.85f;
    /** From here on a widget has two columns' worth of things side by side (four cells of any home screen). */
    static final int WIDE = 250;
    /** What a finger needs. */
    static final int TAP = 48;

    private WidgetFit() { }

    /** A text's size: want, or less where it is wider (width, at size want) than its room. */
    static float line(float want, float width, float room) {
        return room <= 0 || width <= room ? want : want * room / width;
    }

    /** Two cells side by side are never narrower on a phone; one cell of a large tablet (from 720 dp) can be wider. */
    private static final int TWO_CELLS = 110, TWO_CELLS_TABLET = 150;

    /** The balance widget is its + alone: one cell wide, or a row too short for the balance beside the +. */
    static boolean plusAlone(float w, float h, int smallestScreen) {
        return w < (smallestScreen >= 720 ? TWO_CELLS_TABLET : TWO_CELLS) || w < ADD_FROM && h < TALL_FROM;
    }

    // ---- the balance widget

    static final class Balance {
        /** Two cells high: emblem and name, balance, spending over each other. Else one row. */
        boolean tall;
        boolean name = true, spent = true;
        /** Room for "Spent today" on a second line of its own. */
        boolean wrap;
        float scale = 1;
        /** What the balance may be at most: beside it the emblem and the + keep their height. */
        float most = Float.MAX_VALUE;

        /** A line's size: its phone size scaled, never under 85% of the normal one. */
        float size(float phone, float normal) {
            return Math.max(MIN * normal, phone * scale);
        }
    }

    /**
     * Below this a row has no room for the balance beside the +; before 1.5.12 no widget could be made narrower than 180
     * dp, which a phone may round down to 179.
     */
    private static final int ADD_FROM = 179;
    /** The edges, and in both 6 dp to spare: home screens give a little less height than they say (Android 15's: 5). */
    private static final int ROW_PAD = 8, TALL_PAD = 32;
    private static final int TALL_FROM = 130, EMBLEM = 34;

    /**
     * @param name   the three lines' sizes: name, balance, "Spent today"
     * @param picked one account, whose name always stays (its figure could be taken for the total); the total, as
     *               before there was a choice, rather loses its heading than "Spent today"
     */
    static Balance balance(float w, float h, float name, float balance, float spent, boolean picked) {
        Balance f = new Balance();
        if (w <= 0 || h <= 0) return f;
        float room;
        if (w < WIDE && h >= TALL_FROM) {
            f.tall = true;
            /* spending stands on two lines beside the +, so it needs both or the +'s height */
            float top = Math.max(EMBLEM, LINE * name * 14 / 12), foot = Math.max(TAP, 2 * LINE * spent);
            room = h - TALL_PAD;
            if (top + LINE * balance + foot > room) {
                f.spent = false;
                room -= TAP;
                f.most = (room - top) / 1.2f; // a figure alone needs less room above and under it
            } else {
                f.wrap = top + LINE * balance + Math.max(TAP, 3 * LINE * spent) <= room;
                return f;
            }
            f.scale = Math.min(1, room / (top + LINE * balance));
            return f;
        }
        room = h - ROW_PAD;
        float all = LINE * (name + balance + spent);
        if (room < MIN * all) {
            if (!picked) {
                f.name = false;
                all -= LINE * name;
            } else {
                f.spent = false;
                all -= LINE * spent;
            }
        }
        f.scale = Math.min(1, room / all);
        /* at the smallest text the two lines still may not fit a very low widget: the figure alone does */
        if (picked && LINE * (f.size(name, 12) + f.size(balance, 22)) > h) f.scale = 0;
        return f;
    }

    // ---- what a taller balance widget shows under its lines: categories to add to first, then the latest entries

    static final class More {
        /** Rows of categories, and how many are in one. */
        int adds, cols;
        /** Rows of entries. */
        int entries;
        boolean names;
    }

    /** A row of categories is this much higher than an entry's (the layouts' weights): it has a circle and a name. */
    static final float ADD_ROW = 1.2f;
    /** The one-row layout as the head of a taller one: the room above and under its lines together, and its +. */
    private static final int HEAD_PAD = 14, HEAD_ADD = 52;
    /** Under the last row (the layout's 4 dp), and 6 dp to spare. */
    private static final int SPARE = 10;

    /** The height left under (or, two cells wide, between) the balance widget's own lines; f: what balance() gave for them. */
    static float under(Balance f, float h, float name, float balance, float spent) {
        if (!f.spent || f.scale < 1) return 0;
        if (f.tall) return h - TALL_PAD - Math.max(EMBLEM, LINE * name * 14 / 12) - LINE * balance - Math.max(TAP, (f.wrap ? 3 : 2) * LINE * spent);
        return h - SPARE - head(name, balance, spent);
    }

    /** How high the one-row layout is as a head. */
    static float head(float name, float balance, float spent) {
        return HEAD_PAD + Math.max(HEAD_ADD, LINE * (name + balance + spent));
    }

    /**
     * What fits in that height: one row of categories (two in the narrow one, which has two or three in a row), then as
     * many entries as there are and fit; what they leave goes to more categories.
     *
     * @param nameSize a category's name
     * @param entry    an entry's two lines
     */
    static More more(float w, float room, float nameSize, float entry, int cats, int last) {
        More m = new More();
        boolean wide = w >= WIDE;
        float named = 40 + 3 + LINE * nameSize;
        if (cats == 0 && last == 0 || room < TAP) return m;
        m.names = room >= named;
        /* one entry's row where there are both */
        float unit = Math.max(Math.max(TAP, entry), named / ADD_ROW), units = room / unit;
        int most = 0;
        if (cats > 0) {
            m.adds = 1;
            most = (Math.min(cats, GRID_MAX) + cols(w, 2) - 1) / cols(w, 2);
            if (!wide && most > 1 && units >= 2 * ADD_ROW) m.adds = 2;
        }
        m.entries = Math.max(0, Math.min(last, (int) (units - m.adds * ADD_ROW)));
        while (m.adds > 0 && m.adds < most && (m.adds + 1) * ADD_ROW + m.entries <= units) m.adds++;
        if (m.adds > 0) m.cols = Math.min(cats, cols(w, m.adds));
        return m;
    }

    /** How many categories stand in a row. */
    private static int cols(float w, int rows) {
        float in = w - 2 * GRID_PAD;
        int n = w < WIDE ? Math.max(2, (int) (in / 62)) : rows == 1 ? Math.max(5, (int) (in / 70)) : Math.max(4, (int) (in / 84));
        return Math.max(1, Math.min(n, (int) (in / TAP)));
    }

    // ---- quick add

    static final class Grid {
        int cols, rows, count;
        boolean names;
    }

    static final int GRID_PAD = 6;
    /** A circle, at most (dp). */
    static final int CIRCLE = 54;
    private static final int GRID_MAX = 12;

    /** How n categories are laid out, their names nameSize large. */
    static Grid quickAdd(float w, float h, float nameSize, int n) {
        Grid g = new Grid();
        float in = w - 2 * GRID_PAD;
        g.rows = h < 2 * (TAP + GRID_PAD) + 2 ? 1 : h < 230 ? 2 : (int) (h / 96);
        if (w < WIDE) g.cols = Math.max(w < TWO_CELLS ? 1 : 2, (int) (in / 62));
        else if (g.rows == 1) g.cols = Math.max(5, (int) (in / 70)); // five on a home screen of four cells, or of five
        else g.cols = Math.max(4, (int) (in / 84));
        g.cols = Math.max(1, Math.min(g.cols, (int) (in / TAP)));
        g.count = Math.min(Math.min(n, GRID_MAX), g.cols * g.rows);
        if (g.count == 0) return g;
        g.rows = Math.min(g.rows, (g.count + g.cols - 1) / g.cols);
        g.cols = (g.count + g.rows - 1) / g.rows;
        /* the names go before the circles get smaller than 40 dp (the whole place is the button) */
        g.names = (h - 2 * GRID_PAD) / g.rows >= 40 + 3 + LINE * nameSize;
        return g;
    }

    // ---- the month's ring

    static final class Rings {
        /** With the switch and the biggest parts beside it. */
        boolean large;
        int parts;
        /** A long figure leaves no room beside a name: each part has its name over its figure. */
        boolean two;
        /** The ring's room, a square (dp). */
        float ring;
    }

    /** Above and under the ring; the edges and the room between it and what is beside it. */
    static final int RING_PAD = 11, RING_EDGES = 46, PARTS = 4;

    static Rings ring(float w, float h, float partSize, int parts) {
        Rings f = new Rings();
        if (w <= 0 || h <= 0) w = h = 110; // not said: the smallest it can be (res/xml)
        f.large = w >= WIDE && h >= 110;
        f.ring = Math.max(40, f.large ? Math.min(h - 2 * RING_PAD, Math.min(w * 0.45f, w - RING_EDGES - 2 * TAP - 2)) : Math.min(w, h) - 2 * RING_PAD);
        if (f.large) f.parts = parts(h, partRow(partSize), parts);
        return f;
    }

    private static int parts(float h, float row, int parts) {
        return Math.max(0, Math.min(Math.min(PARTS, parts), (int) ((h - TAP - RING_PAD) / row)));
    }

    static float partRow(float partSize) {
        return LINE * partSize + 7;
    }

    /** The parts with their names over their figures, as many as the height holds so; as they were where it holds none. */
    static void two(Rings f, float h, float partSize, int parts) {
        int n = parts(h, partRow(partSize) + LINE * partSize, parts);
        if (n == 0) return;
        f.two = true;
        f.parts = n;
    }

    // ---- the account list

    static final class Rows {
        int rows, more;
        boolean total;
        /** The balance under the name instead of beside it. */
        boolean stacked;
        float moreH, totalH;
    }

    private static final int LIST_PAD = 4, LIST_MAX = 12;

    /** @param beside the names and figures fit beside each other at this width */
    static Rows accounts(float w, float h, float text, float small, int n, boolean beside) {
        Rows f = new Rows();
        f.stacked = w < WIDE || !beside;
        float row = Math.max(TAP, f.stacked ? LINE * (small + text) + 6 : LINE * text + 8), room = h - 2 * LIST_PAD;
        f.moreH = LINE * small + 6;
        f.totalH = LINE * text + 14;
        f.total = w >= WIDE && room >= row + f.totalH + (n > 1 ? f.moreH : 0);
        if (f.total) room -= f.totalH;
        f.rows = Math.min(Math.min(n, LIST_MAX), (int) (room / row));
        if (f.rows < n) f.rows = Math.max(1, Math.min(LIST_MAX, (int) ((room - f.moreH) / row)));
        f.more = f.rows * row + f.moreH <= room ? n - f.rows : 0; // one whole account rather than "+ 4 more" over a cut one
        return f;
    }
}
