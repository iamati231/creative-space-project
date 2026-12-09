package de.creativespace.backend.pages;

/**
 * What kind of page a revision is, which decides how the public site routes and renders it. The set is
 * closed in the database too (CHECK page_revisions_page_type_valid): a new type needs a migration.
 */
public enum PageType {
    /** An ordinary page, including the home page. */
    STANDARD,
    /** One blog post, shown under the blog's path. */
    BLOG_POST,
    /** The list of the blog posts. */
    BLOG_INDEX
}
