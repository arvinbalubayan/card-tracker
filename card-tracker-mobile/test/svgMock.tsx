import { View } from 'react-native';

/** Jest stand-in for imported .svg files. */
export default function SvgMock(props: Record<string, unknown>) {
  return <View testID={typeof props.testID === 'string' ? props.testID : 'svg-mock'} />;
}
