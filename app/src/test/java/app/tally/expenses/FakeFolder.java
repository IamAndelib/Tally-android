package app.tally.expenses;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** A backup folder as Android's file picker hands one over (a document tree), kept in a real folder, that can fail. */
public class FakeFolder extends ContentProvider {
    static final String AUTHORITY = "app.tally.test.folder";
    static final Uri TREE = DocumentsContract.buildTreeDocumentUri(AUTHORITY, "root");

    /** The file that can't be written, nor made when it isn't there, or null. */
    String locked;
    /** Writes are accepted and lost, as a full or faulty card may do. */
    boolean losesWrites;
    /** Thrown by every request: the folder is gone, or Tally may no longer use it. */
    RuntimeException broken;
    /** No room for a new file, as Android's own folders answer it. */
    boolean full;
    /** How many times it still answers "loading", without its files, as a cloud folder just picked does. */
    int loading;
    /** The file that is there but can't be opened to read, or null. */
    String unreadable;
    /** The file its app fails on when it is opened, or null. */
    String faulty;
    /** Its app gives no answer at all. */
    boolean silent;
    /** Run once, when a file is next opened for writing. */
    Runnable onWrite;
    /** The files opened for writing, in order. */
    final List<String> written = new ArrayList<>();
    /** The files deleted, in order. */
    final List<String> deleted = new ArrayList<>();
    private File dir;

    @Override
    public boolean onCreate() {
        dir = new File(getContext().getCacheDir(), "picked");
        return dir.isDirectory() || dir.mkdirs();
    }

    /** A file's text, or null when there is none. */
    String text(String name) throws IOException {
        File f = new File(dir, name);
        return f.exists() ? new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : null;
    }

    /** The names of the files there, in order. */
    List<String> names() {
        String[] n = dir.list();
        Arrays.sort(n);
        return Arrays.asList(n);
    }

    void remove(String name) throws IOException { Files.delete(new File(dir, name).toPath()); }

    void put(String name, String text) throws IOException {
        Files.write(new File(dir, name).toPath(), text.getBytes(StandardCharsets.UTF_8));
    }

    @Override
    public Cursor query(Uri uri, String[] cols, String sel, String[] args, String sort) {
        if (broken != null) throw broken;
        if (silent) return null;
        MatrixCursor c = new MatrixCursor(cols);
        if (loading > 0) {
            loading--;
            Bundle extras = new Bundle();
            extras.putBoolean(DocumentsContract.EXTRA_LOADING, true);
            c.setExtras(extras);
            return c;
        }
        for (String n : dir.list()) c.addRow(new Object[]{n, n}); // a document's id here is its name
        return c;
    }

    @Override
    public Bundle call(String method, String arg, Bundle extras) {
        if (broken != null) throw broken;
        Uri doc = extras.getParcelable("uri");
        Bundle out = new Bundle();
        try {
            if ("android:createDocument".equals(method)) {
                if (full) throw new IllegalStateException("Failed to touch");
                String name = extras.getString(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                if (name.equals(locked)) throw new IllegalStateException("Failed to touch " + name);
                put(name, "");
                out.putParcelable("uri", DocumentsContract.buildDocumentUriUsingTree(TREE, name));
            } else if ("android:deleteDocument".equals(method)) {
                String name = DocumentsContract.getDocumentId(doc);
                deleted.add(name);
                Files.delete(new File(dir, name).toPath());
            }
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        return out;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (broken != null) throw broken;
        String name = DocumentsContract.getDocumentId(uri);
        File f = new File(dir, name);
        if (name.equals(faulty)) throw new IllegalStateException(name);
        if (!mode.contains("w") && name.equals(unreadable)) throw new FileNotFoundException(name);
        if (mode.contains("w")) {
            if (name.equals(locked)) throw new FileNotFoundException(name);
            written.add(name);
            Runnable r = onWrite;
            onWrite = null;
            if (r != null) r.run();
            if (losesWrites) f = new File(dir.getParentFile(), "lost");
        }
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.parseMode(mode));
    }

    @Override
    public String getType(Uri uri) { return "application/json"; }

    @Override
    public Uri insert(Uri uri, ContentValues values) { return null; }

    @Override
    public int delete(Uri uri, String sel, String[] args) { return 0; }

    @Override
    public int update(Uri uri, ContentValues values, String sel, String[] args) { return 0; }
}
