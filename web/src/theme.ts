import { createTheme, type MantineColorsTuple } from '@mantine/core';

/** Legitifiarr's accent, the way Sonarr has blue and Radarr has yellow. Index 6 is the brand color #6D4AFF. */
const legit: MantineColorsTuple = [
  '#f1edff', '#e0d7ff', '#bfadff', '#9c80ff', '#805aff', '#7350ff', '#6d4aff', '#5b3ae4', '#5032cc', '#4428b4',
];

export const theme = createTheme({
  primaryColor: 'legit',
  primaryShade: 6,
  colors: { legit },
  fontFamily: 'Roboto, "open sans", "Helvetica Neue", Helvetica, Arial, sans-serif',
  headings: { fontFamily: 'Roboto, "open sans", "Helvetica Neue", Helvetica, Arial, sans-serif', fontWeight: '400' },
  fontSizes: { xs: '12px', sm: '13px', md: '14px', lg: '16px', xl: '18px' },
  defaultRadius: 'sm',
  components: {
    // *arr "labels": small, square-ish, not upper-cased.
    Badge: { defaultProps: { radius: 'xs' }, styles: { root: { textTransform: 'none', fontWeight: 500 } } },
    Button: { styles: { root: { fontWeight: 400 } } },
    Modal: { defaultProps: { centered: true, size: 'lg' } },
    Table: { defaultProps: { verticalSpacing: 6, horizontalSpacing: 'sm' } },
  },
});
